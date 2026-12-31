// Renderer and the whole image pipeline:
// scene (HDR) -> ambient occlusion + moon shafts -> particles -> bloom -> depth of field -> grade -> antialias + sharpen.
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const DEPTH_FN = /* glsl */`
uniform vec2 uNearFar;
float linDepth( float d ){ return uNearFar.x * uNearFar.y / ( uNearFar.y - d * ( uNearFar.y - uNearFar.x ) ); }`;

const cam2d = new THREE.OrthographicCamera( - 1, 1, 1, - 1, 0, 1 );
const tri = new THREE.BufferGeometry();
tri.setAttribute( 'position', new THREE.Float32BufferAttribute( [ - 1, 3, 0, - 1, - 1, 0, 3, - 1, 0 ], 3 ) );
tri.setAttribute( 'uv', new THREE.Float32BufferAttribute( [ 0, 2, 0, 0, 2, 0 ], 2 ) );
const screenTri = new THREE.Mesh( tri );
screenTri.frustumCulled = false;

export function screenMaterial( fragmentShader, uniforms, extra = {} ) {
	return new THREE.ShaderMaterial( {
		vertexShader: VERT, fragmentShader, uniforms,
		depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, ...extra
	} );
}

const U = v => ( { value: v } );

// ---------------------------------------------------------------- shaders

const AO_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tDepth;
uniform vec2 uTexel, uProj;   // half-res texel, tan(fov/2)*aspect / tan(fov/2)
uniform float uRadius;
${ DEPTH_FN }
// always the exact middle of one texel: a half-size pixel sits on the corner of four, and rounding would pick another one per row
vec3 viewPos( vec2 uv ){ vec2 s = vec2( textureSize( tDepth, 0 ) ); uv = ( floor( uv * s + 0.25 ) + 0.5 ) / s; float z = linDepth( textureLod( tDepth, uv, 0.0 ).r ); return vec3( ( uv * 2.0 - 1.0 ) * uProj * z, -z ); }
void main(){
	vec3 p = viewPos( vUv );
	float z = -p.z;
	if ( z > 70.0 ) { gl_FragColor = vec4( 1.0, z, 0.0, 1.0 ); return; }
	vec3 px = viewPos( vUv + vec2( uTexel.x, 0.0 ) ) - p, nx = p - viewPos( vUv - vec2( uTexel.x, 0.0 ) );
	vec3 py = viewPos( vUv + vec2( 0.0, uTexel.y ) ) - p, ny = p - viewPos( vUv - vec2( 0.0, uTexel.y ) );
	vec3 n = normalize( cross( abs( px.z ) < abs( nx.z ) ? px : nx, abs( py.z ) < abs( ny.z ) ? py : ny ) );
	vec2 q = mod( floor( gl_FragCoord.xy ), 4.0 );
	float rot = ( q.x + q.y * 4.0 ) * 0.39269908 * 5.0;
	float rScreen = min( uRadius / ( z * uProj.y ) * 0.5, 0.18 );
	float occ = 0.0;
	for ( int i = 0; i < AO_TAPS; i ++ ) {
		float a = ( float( i ) + 0.5 ) / float( AO_TAPS );
		float th = a * 6.2831853 * 3.0 + rot;
		vec2 o = vec2( cos( th ) / uProj.x * uProj.y, sin( th ) ) * a * rScreen;
		vec3 v = viewPos( vUv + o ) - p;
		float vv = dot( v, v ), vn = dot( v, n );
		float f = max( uRadius * uRadius - vv, 0.0 );
		occ += f * f * f * max( ( vn - 0.012 - z * 0.0012 ) / ( 0.01 + vv ), 0.0 );
	}
	float r2 = uRadius * uRadius;
	float ao = max( 0.0, 1.0 - occ * 5.0 / ( r2 * r2 * r2 ) / float( AO_TAPS ) * uRadius * 1.35 );
	gl_FragColor = vec4( mix( ao, 1.0, smoothstep( 40.0, 70.0, z ) ), z, 0.0, 1.0 );
}`;

const AO_BLUR = /* glsl */`
varying vec2 vUv;
uniform sampler2D tAO; uniform vec2 uTexel;
void main(){
	vec2 c = textureLod( tAO, vUv, 0.0 ).rg; float s = 0.0, w = 0.0;
	for ( int y = -2; y < 2; y ++ ) for ( int x = -2; x < 2; x ++ ) {
		vec2 t = textureLod( tAO, vUv + ( vec2( x, y ) + 0.5 ) * uTexel, 0.0 ).rg;
		float k = max( 0.0, 1.0 - abs( t.g - c.g ) / ( 0.06 * c.g + 0.05 ) ) + 1e-4;
		s += t.r * k; w += k;
	}
	gl_FragColor = vec4( s / w, c.g, 0.0, 1.0 );
}`;

const SHAFT_FRAG = /* glsl */`
precision highp sampler2DShadow;
varying vec2 vUv;
uniform sampler2D tDepth, tNoise;
uniform sampler2DShadow tShadow;
uniform mat4 uShadowMat, uInvProj, uCamWorld;
uniform vec3 uCamPos, uMoonDir, uMoonCol, uMistCol;
uniform float uTime, uDensity, uMist, uHasShadow;
uniform vec4 uLightPos[ 4 ]; uniform vec3 uLightCol[ 4 ]; uniform vec4 uWash;
float bell( float x ){ return tanh( 1.2 * x ); }
void main(){
	float d = textureLod( tDepth, vUv, 0.0 ).r;
	vec4 v = uInvProj * vec4( vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 ); v /= v.w;
	vec3 wp = ( uCamWorld * v ).xyz, ray = wp - uCamPos;
	float len = length( ray ); vec3 dir = ray / len;
	float maxLen = min( len, 46.0 );
	vec2 q = mod( floor( gl_FragCoord.xy ), 4.0 );
	float jit = mod( q.x * 5.0 + q.y * 7.0 + floor( q.y * 0.5 ) * 3.0, 16.0 ) / 16.0;
	float lit = 0.0, fog = 0.0, prev = 0.0;
	for ( int i = 0; i < SHAFT_STEPS; i ++ ) {
		float f = ( float( i ) + jit + 0.5 ) / float( SHAFT_STEPS ); f = f * ( 0.35 + 0.65 * f );
		float t = min( f, 1.0 ) * maxLen; float dt = t - prev; prev = t;
		vec3 p = uCamPos + dir * t;
		vec2 nuv = p.xz * 0.045 + vec2( uTime * 0.011, uTime * 0.007 + p.y * 0.05 );
		float n = textureLod( tNoise, nuv, 0.0 ).r * 0.65 + textureLod( tNoise, nuv * 2.7 - uTime * 0.013, 0.0 ).g * 0.35;
		float h = max( p.y, 0.0 );
		float body = exp( - h * 0.16 ) * ( 0.35 + 1.3 * n );
		float low = exp( - h * 1.9 ) * smoothstep( 0.32, 0.78, n );
		float s = 1.0;
		if ( uHasShadow > 0.5 ) {
			vec4 sc = uShadowMat * vec4( p, 1.0 ); sc.xyz /= sc.w;
			if ( all( greaterThan( sc.xyz, vec3( 0.0 ) ) ) && all( lessThan( sc.xyz, vec3( 1.0 ) ) ) ) s = textureLod( tShadow, vec3( sc.xy, sc.z - 0.002 ), 0.0 );
		}
		lit += body * s * dt;
		fog += low * ( 0.35 + 0.65 * s ) * dt;
	}
	float mu = dot( dir, uMoonDir );
	float g = 0.68, hg = ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * mu, 1.5 );
	vec3 col = uMoonCol * lit * uDensity * ( 0.055 + 0.16 * hg ) + uMistCol * fog * uMist;
	for ( int i = 0; i < 4; i ++ ) {
		float I = uLightPos[ i ].w; if ( I <= 0.0 ) continue;
		vec3 q3 = uCamPos - uLightPos[ i ].xyz; float b = dot( dir, q3 );
		float c = 1.0 / sqrt( max( 0.05, dot( q3, q3 ) - b * b ) );
		col += uLightCol[ i ] * I * min( c, 1.6 ) * ( atan( ( maxLen + b ) * c ) - atan( b * c ) ) * 0.0020;
	}
	if ( uWash.w > 0.0 ) {   // the morning crosses the field as a wall of light
		float sd = dot( dir.xz, uWash.xy ), s0 = dot( uCamPos.xz, uWash.xy ) - uWash.z, W = 2.6, T = min( len, 160.0 );
		sd = sd < 0.0 ? min( sd, -0.02 ) : max( sd, 0.02 );
		float through = W * 0.886 / abs( sd ) * abs( bell( ( s0 + sd * T ) / W ) - bell( s0 / W ) );
		vec3 p = uCamPos + dir * clamp( - s0 / sd, 0.0, T ); float side = dot( p.xz, vec2( - uWash.y, uWash.x ) );
		float beams = 0.35 + 1.3 * smoothstep( 0.30, 0.80, textureLod( tNoise, vec2( side * 0.045 + p.y * 0.012, uTime * 0.012 ), 0.0 ).r );
		col += vec3( 1.0, 0.72, 0.42 ) * uWash.w * min( through, 14.0 ) * 0.055 * beams * exp( - max( p.y, 0.0 ) * 0.085 );
	}
	gl_FragColor = vec4( col, linDepth0( d ) );
}`.replace( 'void main(){', `uniform vec2 uNearFar;
float linDepth0( float d ){ return uNearFar.x * uNearFar.y / ( uNearFar.y - d * ( uNearFar.y - uNearFar.x ) ); }
void main(){` );

const SHAFT_BLUR = /* glsl */`
varying vec2 vUv;
uniform sampler2D tMap; uniform vec2 uTexel;
void main(){
	vec4 c = textureLod( tMap, vUv, 0.0 ); vec3 s = vec3( 0.0 ); float w = 0.0;
	for ( int y = -2; y < 2; y ++ ) for ( int x = -2; x < 2; x ++ ) {
		vec4 t = textureLod( tMap, vUv + ( vec2( x, y ) + 0.5 ) * uTexel, 0.0 );
		float k = max( 0.0, 1.0 - abs( t.a - c.a ) / ( 0.12 * c.a + 0.1 ) ) + 1e-3;
		s += t.rgb * k; w += k;
	}
	gl_FragColor = vec4( s / w, c.a );
}`;

const APPLY_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene, tDepth, tAO, tShaft;
uniform vec2 uShaftTexel; uniform float uAO, uShaft; uniform vec4 uWash; uniform mat4 uInvProj, uCamWorld;
${ DEPTH_FN }
void main(){
	ivec2 px = ivec2( gl_FragCoord.xy ); vec3 c = texelFetch( tScene, px, 0 ).rgb;
	if ( ! ( c.r + c.g + c.b < 1e5 ) ) {   // a pixel that is not a number: its neighbours know better
		vec3 s = vec3( 0.0 ); float w = 0.0;
		for ( int i = 0; i < 4; i ++ ) { vec3 q = texelFetch( tScene, px + ( i < 2 ? ivec2( i * 4 - 2, 0 ) : ivec2( 0, i * 4 - 10 ) ), 0 ).rgb; if ( q.r + q.g + q.b < 1e5 ) { s += q; w += 1.0; } }
		c = w > 0.0 ? s / w : vec3( 0.0 );
	}
	c = clamp( c, vec3( 0.0 ), vec3( 60.0 ) );
	#ifdef USE_AO
		float ao = textureLod( tAO, vUv, 0.0 ).r;
		float lum = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
		ao = mix( 1.0, ao, uAO * ( 1.0 - smoothstep( 0.6, 2.2, lum ) ) );
		c *= mix( vec3( ao ), vec3( 1.0 ), vec3( 0.10, 0.03, 0.0 ) * ( 1.0 - ao ) );
	#endif
	#ifdef USE_SHAFT
		// upsample that keeps the edges of near things
		float z = linDepth( textureLod( tDepth, vUv, 0.0 ).r );
		vec3 s = vec3( 0.0 ); float w = 0.0;
		for ( int i = 0; i < 4; i ++ ) {
			vec2 o = vec2( ( i & 1 ) == 0 ? -0.5 : 0.5, i < 2 ? -0.5 : 0.5 );
			vec4 t = textureLod( tShaft, vUv + o * uShaftTexel, 0.0 );
			float k = 1.0 / ( 0.02 + abs( t.a - z ) / z );
			s += t.rgb * k; w += k;
		}
		c += s / w * uShaft;
	#endif
	if ( uWash.w > 0.0 ) {   // and lies on the linen for a moment
		float dz = textureLod( tDepth, vUv, 0.0 ).r;
		if ( dz < 1.0 ) {
			vec4 v = uInvProj * vec4( vUv * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0 ); vec3 p = ( uCamWorld * vec4( v.xyz / v.w, 1.0 ) ).xyz;
			float x = dot( p.xz, uWash.xy ) + 1.6 * sin( p.x * 0.9 + 2.0 * sin( p.z * 0.37 ) ) - uWash.z;
			c *= 1.0 + uWash.w * ( 1.5 * exp( - x * x * 0.16 ) + 0.5 * smoothstep( -1.0, 2.0, x ) * exp( - max( x, 0.0 ) * 0.10 ) ) * vec3( 1.0, 0.82, 0.56 );
		}
	}
	gl_FragColor = vec4( c, 1.0 );
}`;

const DOWN_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tMap; uniform vec2 uTexel; uniform vec2 uKnee;
vec3 T( float x, float y ){ return textureLod( tMap, vUv + vec2( x, y ) * uTexel, 0.0 ).rgb; }
vec3 pre( vec3 c ){
	#ifdef FIRST
		float l = max( c.r, max( c.g, c.b ) );
		float s = clamp( l - uKnee.x + uKnee.y, 0.0, 2.0 * uKnee.y ); s = s * s / ( 4.0 * uKnee.y + 1e-4 );
		c *= max( s, l - uKnee.x ) / max( l, 1e-4 );
		c = min( c, vec3( 12.0 ) );
	#endif
	return c;
}
float kw( vec3 c ){
	#ifdef FIRST
		return 1.0 / ( 1.0 + max( c.r, max( c.g, c.b ) ) );
	#else
		return 1.0;
	#endif
}
void main(){
	vec3 a = T( -2.0, 2.0 ), b = T( 0.0, 2.0 ), c = T( 2.0, 2.0 ), d = T( -2.0, 0.0 ), e = T( 0.0, 0.0 ), f = T( 2.0, 0.0 );
	vec3 g = T( -2.0, -2.0 ), h = T( 0.0, -2.0 ), i = T( 2.0, -2.0 ), j = T( -1.0, 1.0 ), k = T( 1.0, 1.0 ), l = T( -1.0, -1.0 ), m = T( 1.0, -1.0 );
	vec3 g0 = pre( ( j + k + l + m ) * 0.25 ), g1 = pre( ( a + b + d + e ) * 0.25 ), g2 = pre( ( b + c + e + f ) * 0.25 ), g3 = pre( ( d + e + g + h ) * 0.25 ), g4 = pre( ( e + f + h + i ) * 0.25 );
	float w0 = 0.5 * kw( g0 ), w1 = 0.125 * kw( g1 ), w2 = 0.125 * kw( g2 ), w3 = 0.125 * kw( g3 ), w4 = 0.125 * kw( g4 );
	gl_FragColor = vec4( ( g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4 ) / ( w0 + w1 + w2 + w3 + w4 ), 1.0 );
}`;

const UP_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tMap; uniform vec2 uTexel; uniform float uAmt;
void main(){
	vec2 t = uTexel;
	vec3 s = textureLod( tMap, vUv, 0.0 ).rgb * 4.0;
	s += ( textureLod( tMap, vUv + vec2( t.x, 0.0 ), 0.0 ).rgb + textureLod( tMap, vUv - vec2( t.x, 0.0 ), 0.0 ).rgb + textureLod( tMap, vUv + vec2( 0.0, t.y ), 0.0 ).rgb + textureLod( tMap, vUv - vec2( 0.0, t.y ), 0.0 ).rgb ) * 2.0;
	s += textureLod( tMap, vUv + t, 0.0 ).rgb + textureLod( tMap, vUv - t, 0.0 ).rgb + textureLod( tMap, vUv + vec2( t.x, -t.y ), 0.0 ).rgb + textureLod( tMap, vUv + vec2( -t.x, t.y ), 0.0 ).rgb;
	gl_FragColor = vec4( s / 16.0 * uAmt, 1.0 );
}`;

const DOF_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tHdr, tDepth; uniform vec2 uTexel; uniform float uFocus, uRange, uMaxCoc;
${ DEPTH_FN }
float coc( float z ){ return clamp( ( z - uFocus ) / uRange * ( z < uFocus ? 1.6 : 1.0 ), -1.0, 1.0 ) * uMaxCoc; }
void main(){
	float z = linDepth( textureLod( tDepth, vUv, 0.0 ).r ), c0 = coc( z );
	vec3 s = min( textureLod( tHdr, vUv, 0.0 ).rgb, vec3( 14.0 ) ); float w = 1.0;
	float r = 0.6;
	for ( int i = 1; i < 34; i ++ ) {
		float th = float( i ) * 2.39996323; r = sqrt( float( i ) / 34.0 ) * uMaxCoc;
		vec2 uv = vUv + vec2( cos( th ), sin( th ) ) * r * uTexel;
		float zs = linDepth( textureLod( tDepth, uv, 0.0 ).r ), cs = abs( coc( zs ) );
		if ( zs > z ) cs = min( cs, abs( c0 ) * 2.0 );
		vec3 t = min( textureLod( tHdr, uv, 0.0 ).rgb, vec3( 14.0 ) );
		float m = smoothstep( r - 1.0, r + 1.0, cs );
		s += mix( s / w, t, m ); w += 1.0;
	}
	gl_FragColor = vec4( s / w, smoothstep( 0.3, 1.6, abs( c0 ) ) );
}`;

const GRADE_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tHdr, tBloom, tDof;
uniform float uTime, uAspect, uExposure, uContrast, uSat, uBloom, uVignette, uGrain, uRadial, uChroma, uHurt, uLow, uDof;
uniform vec3 uShadowTint, uLightTint, uVigCol, uFlash, uHurtCol;
uniform vec2 uCenter;
uniform vec4 uShock[ 3 ];
float hash( vec2 p ){ vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float vnoise( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
vec3 S( vec2 uv ){
	vec3 c = textureLod( tHdr, uv, 0.0 ).rgb;
	#ifdef USE_DOF
		vec4 b = textureLod( tDof, uv, 0.0 ); c = mix( c, b.rgb, b.a * uDof );
	#endif
	return c;
}
vec3 aces( vec3 v ){
	v = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 ) * v;
	vec3 a = v * ( v + 0.0245786 ) - 0.000090537, b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
	return clamp( mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 ) * ( a / b ), 0.0, 1.0 );
}
void main(){
	vec2 uv = vUv, asp = vec2( uAspect, 1.0 );
	float ringLight = 0.0;
	for ( int i = 0; i < 3; i ++ ) {
		vec4 k = uShock[ i ]; if ( k.w <= 0.0 ) continue;
		vec2 dv = ( vUv - k.xy ) * asp; float r = length( dv ), x = ( r - k.z ) / 0.07;
		float g = exp( - x * x ) * k.w;
		uv -= dv / max( r, 1e-4 ) / asp * g * 0.040;
		ringLight += g * 0.10;
	}
	vec2 dc = uv - uCenter;
	vec3 c;
	if ( uRadial > 0.002 ) {
		c = vec3( 0.0 ); float j = hash( gl_FragCoord.xy ) * 0.125, r2 = dot( dc * asp, dc * asp );
		float amt = uRadial * 0.22 * smoothstep( 0.0, 0.55, sqrt( r2 ) );
		for ( int i = 0; i < 8; i ++ ) { float k = 1.0 - amt * ( float( i ) / 8.0 + j ); vec3 t = S( uCenter + dc * k ); c += t * vec3( 1.0 + ( 0.5 - float( i ) / 7.0 ) * 0.2, 1.0, 1.0 - ( 0.5 - float( i ) / 7.0 ) * 0.2 ); }
		c /= 8.0;
	} else if ( uChroma > 0.0004 ) {
		vec2 o = ( uv - 0.5 ) * dot( uv - 0.5, uv - 0.5 ) * uChroma * 0.06;
		c = vec3( S( uv + o ).r, S( uv ).g, S( uv - o ).b );
	} else c = S( uv );
	vec3 bl = textureLod( tBloom, uv, 0.0 ).rgb;
	c += bl * uBloom * 0.4;
	c *= 1.0 + ringLight;
	c += uFlash;

	c *= uExposure;
	float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = mix( vec3( l ), c, uSat );
	c *= mix( uShadowTint, uLightTint, smoothstep( 0.0, 0.55, l ) );
	c = max( c, 0.0 );
	c = 0.18 * pow( c / 0.18 + 1e-5, vec3( uContrast ) );

	vec2 e = ( vUv - 0.5 ) * vec2( mix( 1.0, uAspect, 0.45 ), 1.0 );
	float ed = dot( e, e );
	float vig = 1.0 - smoothstep( 0.10, 0.62, ed ) * uVignette;
	c = mix( uVigCol * dot( c, vec3( 0.333 ) ), c, vig );
	c = aces( c * 1.55 );

	if ( uHurt + uLow > 0.003 ) {
		float ang = atan( e.y, e.x );
		float vein = vnoise( vec2( ang * 5.0, 1.0 + ed * 5.0 - uTime * 0.25 ) ) * 0.6 + vnoise( vec2( ang * 17.0, ed * 16.0 - uTime * 0.6 ) ) * 0.4;
		float m = smoothstep( 0.10, 0.62, ed + ( vein - 0.55 ) * 0.18 );
		c = mix( c, uHurtCol * ( 0.25 + 0.75 * dot( c, vec3( 0.4 ) ) ), clamp( m * uHurt + smoothstep( 0.18, 0.58, ed + ( vein - 0.5 ) * 0.2 ) * uLow, 0.0, 0.92 ) );
	}
	c = mix( c * 12.92, 1.055 * pow( max( c, vec3( 1e-5 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
	float gn = hash( gl_FragCoord.xy + fract( uTime * 7.13 ) * 311.0 ) - 0.5;
	c += gn * ( uGrain * ( 1.0 - 0.6 * dot( c, vec3( 0.333 ) ) ) + 0.0039 );
	gl_FragColor = vec4( c, 1.0 );
}`;

const FINAL_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tMap; uniform vec2 uTexel; uniform float uSharp;
vec3 T( vec2 o ){ return textureLod( tMap, vUv + o * uTexel, 0.0 ).rgb; }
float L( vec3 c ){ return dot( c, vec3( 0.299, 0.587, 0.114 ) ); }
void main(){
	vec3 m = T( vec2( 0.0 ) ), n = T( vec2( 0.0, 1.0 ) ), s = T( vec2( 0.0, -1.0 ) ), e = T( vec2( 1.0, 0.0 ) ), w = T( vec2( -1.0, 0.0 ) );
	vec3 col = m;
	#ifdef USE_FXAA
		float nw = L( T( vec2( -1.0, 1.0 ) ) ), ne = L( T( vec2( 1.0, 1.0 ) ) ), sw = L( T( vec2( -1.0, -1.0 ) ) ), se = L( T( vec2( 1.0, -1.0 ) ) );
		float lm = L( m ), ln = L( n ), ls = L( s ), le = L( e ), lw = L( w );
		float mn = min( lm, min( min( ln, ls ), min( le, lw ) ) ), mx = max( lm, max( max( ln, ls ), max( le, lw ) ) );
		if ( mx - mn > max( 0.028, mx * 0.10 ) ) {
			vec2 dir = vec2( - ( ( nw + ne ) - ( sw + se ) ), ( nw + sw ) - ( ne + se ) );
			float red = max( ( nw + ne + sw + se ) * 0.03125, 0.0078125 );
			dir = clamp( dir / ( min( abs( dir.x ), abs( dir.y ) ) + red ), -8.0, 8.0 );
			vec3 a = 0.5 * ( T( dir * ( 1.0 / 3.0 - 0.5 ) ) + T( dir * ( 2.0 / 3.0 - 0.5 ) ) );
			vec3 b = a * 0.5 + 0.25 * ( T( dir * -0.5 ) + T( dir * 0.5 ) );
			float lb = L( b );
			col = ( lb < min( mn, min( min( nw, ne ), min( sw, se ) ) ) || lb > max( mx, max( max( nw, ne ), max( sw, se ) ) ) ) ? a : b;
		}
	#endif
	vec3 lo = min( m, min( min( n, s ), min( e, w ) ) ), hi = max( m, max( max( n, s ), max( e, w ) ) );
	vec3 amp = sqrt( clamp( min( lo, 1.0 - hi ) / max( hi, 1e-3 ), 0.0, 1.0 ) );
	float k = - uSharp * 0.2 * amp.g;
	col = ( col + ( n + s + e + w ) * k ) / ( 1.0 + 4.0 * k );
	gl_FragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
}`;

// ---------------------------------------------------------------- moods (colour grades)

const c3 = ( r, g, b ) => new THREE.Vector3( r, g, b );
export const MOODS = {
	menu: { exposure: 0.80, contrast: 1.14, sat: 0.95, bloom: 0.85, vignette: 0.75, grain: 0.030, shaft: 1.25, mist: 1.0, chroma: 0.12, shadow: c3( 0.86, 0.95, 1.18 ), light: c3( 1.04, 1.0, 0.95 ), vig: c3( 0.05, 0.06, 0.12 ) },
	intro: { exposure: 0.78, contrast: 1.15, sat: 0.95, bloom: 0.85, vignette: 0.85, grain: 0.030, shaft: 1.3, mist: 1.1, chroma: 0.12, shadow: c3( 0.86, 0.95, 1.18 ), light: c3( 1.04, 1.0, 0.95 ), vig: c3( 0.05, 0.06, 0.12 ) },
	phase1: { exposure: 0.80, contrast: 1.15, sat: 1.02, bloom: 0.72, vignette: 0.52, grain: 0.022, shaft: 1.0, mist: 0.9, chroma: 0.07, shadow: c3( 0.88, 0.96, 1.15 ), light: c3( 1.04, 1.0, 0.95 ), vig: c3( 0.06, 0.07, 0.13 ) },
	phase2: { exposure: 1.05, contrast: 1.12, sat: 1.08, bloom: 0.85, vignette: 0.62, grain: 0.028, shaft: 1.1, mist: 1.1, chroma: 0.14, shadow: c3( 1.10, 0.88, 1.02 ), light: c3( 1.08, 0.99, 0.92 ), vig: c3( 0.14, 0.03, 0.06 ) },
	death: { exposure: 0.72, contrast: 1.18, sat: 0.30, bloom: 0.8, vignette: 1.0, grain: 0.050, shaft: 0.8, mist: 1.2, chroma: 0.5, shadow: c3( 0.92, 0.92, 1.06 ), light: c3( 1.0, 0.98, 0.98 ), vig: c3( 0.03, 0.0, 0.01 ) },
	victory: { exposure: 0.95, contrast: 1.07, sat: 1.05, bloom: 1.05, vignette: 0.45, grain: 0.020, shaft: 1.7, mist: 1.0, chroma: 0.05, shadow: c3( 1.02, 0.96, 1.04 ), light: c3( 1.10, 1.02, 0.88 ), vig: c3( 0.10, 0.07, 0.05 ) }
};

const TIERS = {
	low: { msaa: 0, ao: 0, shaft: 8, scale: 0.7, minScale: 0.5, mips: 5 },
	medium: { msaa: 0, ao: 7, shaft: 10, scale: 0.9, minScale: 0.55, mips: 6 },
	high: { msaa: 4, ao: 10, shaft: 16, scale: 1, minScale: 0.6, mips: 6 }
};

function noiseTexture() {
	// two octaves of tiling value noise, r and g independent
	const n = 128, data = new Uint8Array( n * n * 4 );
	const lattice = ( cells, seed ) => { const a = new Float32Array( cells * cells ); let s = seed; for ( let i = 0; i < a.length; i ++ ) { s = ( s * 16807 ) % 2147483647; a[ i ] = s / 2147483647; } return a; };
	const sample = ( a, cells, x, y ) => { const fx = x * cells, fy = y * cells, ix = Math.floor( fx ), iy = Math.floor( fy ); let u = fx - ix, v = fy - iy; u = u * u * ( 3 - 2 * u ); v = v * v * ( 3 - 2 * v );
		const g = ( i, j ) => a[ ( i % cells ) + ( j % cells ) * cells ]; return ( g( ix, iy ) * ( 1 - u ) + g( ix + 1, iy ) * u ) * ( 1 - v ) + ( g( ix, iy + 1 ) * ( 1 - u ) + g( ix + 1, iy + 1 ) * u ) * v; };
	const L = [ 0, 1, 2, 3 ].map( k => [ lattice( 6, 11 + k ), lattice( 13, 91 + k ), lattice( 29, 331 + k ) ] );
	for ( let y = 0; y < n; y ++ ) for ( let x = 0; x < n; x ++ ) for ( let k = 0; k < 4; k ++ )
		data[ ( x + y * n ) * 4 + k ] = 255 * ( sample( L[ k ][ 0 ], 6, x / n, y / n ) * 0.55 + sample( L[ k ][ 1 ], 13, x / n, y / n ) * 0.3 + sample( L[ k ][ 2 ], 29, x / n, y / n ) * 0.15 );
	const t = new THREE.DataTexture( data, n, n, THREE.RGBAFormat );
	t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
	return t;
}

export function createRenderer( canvas ) {
	const renderer = new THREE.WebGLRenderer( { canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' } );
	renderer.setPixelRatio( 1 );
	renderer.toneMapping = THREE.NoToneMapping;
	renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFShadowMap;
	renderer.autoClear = true;
	renderer.info.autoReset = false;
	return renderer;
}

export function guessTier( renderer ) {
	const gl = renderer.getContext(), e = gl.getExtension( 'WEBGL_debug_renderer_info' );
	const name = String( gl.getParameter( e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER ) );
	if ( /swiftshader|llvmpipe|software|basic render/i.test( name ) ) return 'low';
	if ( /geforce|nvidia|rtx|gtx|quadro|radeon rx|radeon pro|arc\(tm\) [ab]|apple m\d (pro|max|ultra)/i.test( name ) ) return 'high';
	if ( /arc\(tm\)/i.test( name ) ) return 'medium';
	if ( /intel|uhd|iris|radeon\(tm\)( vega.*)? graphics|adreno|mali/i.test( name ) ) return 'low';   // shares its memory with the rest of the laptop: start lean, the resolution climbs by itself
	return 'medium';
}

export function createPost( { renderer, scene, camera, fxScene, options = {} } ) {

	const HF = THREE.HalfFloatType;
	const noise = noiseTexture();
	let tierName = 'high', tier = TIERS.high, auto = true, scale = 1;
	let outW = 2, outH = 2, W = 2, H = 2;
	let rtScene, rtHdr, rtLdr, rtAO, rtAO2, rtShaft, rtShaft2, rtDof, mips = [];

	const rt = ( w, h, o = {} ) => new THREE.WebGLRenderTarget( Math.max( 1, w | 0 ), Math.max( 1, h | 0 ), { type: HF, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, ...o } );
	const packed = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat };

	// ---- materials
	const nearFar = U( new THREE.Vector2( 0.1, 200 ) ), invProj = U( new THREE.Matrix4() ), camWorld = U( new THREE.Matrix4() ), camPos = U( new THREE.Vector3() ), time = U( 0 );
	const mAO = screenMaterial( AO_FRAG, { tDepth: U( null ), uTexel: U( new THREE.Vector2() ), uProj: U( new THREE.Vector2() ), uRadius: U( 0.85 ), uNearFar: nearFar }, { defines: { AO_TAPS: 10 } } );
	const mAOBlur = screenMaterial( AO_BLUR, { tAO: U( null ), uTexel: U( new THREE.Vector2() ) } );
	const lightPos = [ 0, 1, 2, 3 ].map( () => new THREE.Vector4() ), lightCol = [ 0, 1, 2, 3 ].map( () => new THREE.Vector3() );
	const wash = U( new THREE.Vector4( 0.124, - 0.992, 70, 0 ) );   // towards the window, how far it has come, how bright
	const mShaft = screenMaterial( SHAFT_FRAG, {
		tDepth: U( null ), tNoise: U( noise ), tShadow: U( null ), uShadowMat: U( new THREE.Matrix4() ), uInvProj: invProj, uCamWorld: camWorld, uCamPos: camPos,
		uMoonDir: U( new THREE.Vector3( 0, 0.5, - 1 ).normalize() ), uMoonCol: U( new THREE.Vector3( 0.6, 0.75, 1 ) ), uMistCol: U( new THREE.Vector3( 0.3, 0.36, 0.5 ) ),
		uWash: wash, uTime: time, uDensity: U( 0.3 ), uMist: U( 0.02 ), uHasShadow: U( 0 ), uNearFar: nearFar, uLightPos: U( lightPos ), uLightCol: U( lightCol )
	}, { defines: { SHAFT_STEPS: 14 } } );
	const mShaftBlur = screenMaterial( SHAFT_BLUR, { tMap: U( null ), uTexel: U( new THREE.Vector2() ) } );
	const mApply = screenMaterial( APPLY_FRAG, { tScene: U( null ), tDepth: U( null ), tAO: U( null ), tShaft: U( null ), uShaftTexel: U( new THREE.Vector2() ), uAO: U( 0.95 ), uShaft: U( 1 ), uNearFar: nearFar, uWash: wash, uInvProj: invProj, uCamWorld: camWorld }, { defines: { USE_AO: 1, USE_SHAFT: 1 } } );
	const knee = U( new THREE.Vector2( 0.95, 0.45 ) );
	const mDown0 = screenMaterial( DOWN_FRAG, { tMap: U( null ), uTexel: U( new THREE.Vector2() ), uKnee: knee }, { defines: { FIRST: 1 } } );
	const mDown = screenMaterial( DOWN_FRAG, { tMap: U( null ), uTexel: U( new THREE.Vector2() ), uKnee: knee } );
	const mUp = screenMaterial( UP_FRAG, { tMap: U( null ), uTexel: U( new THREE.Vector2() ), uAmt: U( 1 ) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true } );
	const mDof = screenMaterial( DOF_FRAG, { tHdr: U( null ), tDepth: U( null ), uTexel: U( new THREE.Vector2() ), uFocus: U( 8 ), uRange: U( 10 ), uMaxCoc: U( 9 ), uNearFar: nearFar } );
	const shocks = [ 0, 1, 2 ].map( () => new THREE.Vector4( 0.5, 0.5, 0, 0 ) );
	const mGrade = screenMaterial( GRADE_FRAG, {
		tHdr: U( null ), tBloom: U( null ), tDof: U( null ), uTime: time, uAspect: U( 1.77 ), uExposure: U( 1 ), uContrast: U( 1 ), uSat: U( 1 ), uBloom: U( 0.7 ), uVignette: U( 0.5 ), uGrain: U( 0.02 ),
		uRadial: U( 0 ), uChroma: U( 0 ), uHurt: U( 0 ), uLow: U( 0 ), uDof: U( 0 ), uShadowTint: U( c3( 1, 1, 1 ) ), uLightTint: U( c3( 1, 1, 1 ) ), uVigCol: U( c3( 0, 0, 0 ) ),
		uFlash: U( c3( 0, 0, 0 ) ), uHurtCol: U( c3( 0.62, 0.05, 0.10 ) ), uCenter: U( new THREE.Vector2( 0.5, 0.5 ) ), uShock: U( shocks )
	} );
	const mFinal = screenMaterial( FINAL_FRAG, { tMap: U( null ), uTexel: U( new THREE.Vector2() ), uSharp: U( 0.5 ) }, { defines: { USE_FXAA: 1 } } );

	function setDefine( m, name, on ) {
		const has = m.defines[ name ] !== undefined;
		if ( typeof on === 'number' && on > 0 ) { if ( m.defines[ name ] !== on ) { m.defines[ name ] = on; m.needsUpdate = true; } return; }
		if ( !! on !== has ) { if ( on ) m.defines[ name ] = 1; else delete m.defines[ name ]; m.needsUpdate = true; }
	}

	function free() {
		for ( const t of [ rtScene, rtHdr, rtLdr, rtAO, rtAO2, rtShaft, rtShaft2, rtDof, ...mips ] ) if ( t ) { if ( t.depthTexture ) t.depthTexture.dispose(); t.dispose(); }
		mips = []; rtDof = null;
	}

	function allocate() {
		free();
		W = Math.max( 320, Math.round( outW * scale ) & ~ 1 ); H = Math.max( 180, Math.round( outH * scale ) & ~ 1 );
		const depthTexture = new THREE.DepthTexture( W, H, THREE.UnsignedIntType );
		depthTexture.minFilter = depthTexture.magFilter = THREE.NearestFilter;
		rtScene = rt( W, H, { depthBuffer: true, depthTexture, samples: tier.msaa } );
		rtHdr = rt( W, H );
		rtLdr = rt( W, H, { type: THREE.UnsignedByteType } );
		const hw = W >> 1, hh = H >> 1, qw = W >> 2, qh = H >> 2;
		rtAO = rt( hw, hh, { format: THREE.RGFormat } ); rtAO2 = rt( hw, hh, { format: THREE.RGFormat } );
		rtShaft = rt( qw, qh ); rtShaft2 = rt( qw, qh );
		let w = hw, h = hh; mips = [];
		for ( let i = 0; i < tier.mips && w > 8 && h > 8; i ++ ) { mips.push( rt( w, h, packed ) ); w >>= 1; h >>= 1; }

		mAO.uniforms.uTexel.value.set( 1 / hw, 1 / hh ); mAOBlur.uniforms.uTexel.value.set( 1 / hw, 1 / hh );
		mShaftBlur.uniforms.uTexel.value.set( 1 / qw, 1 / qh ); mApply.uniforms.uShaftTexel.value.set( 1 / qw, 1 / qh );
		mFinal.uniforms.uTexel.value.set( 1 / W, 1 / H ); mFinal.uniforms.uSharp.value = scale < 0.65 ? 0.3 : scale < 0.95 ? 0.75 : 0.5;
		mGrade.uniforms.uAspect.value = outW / outH;
		setDefine( mAO, 'AO_TAPS', Math.max( 1, tier.ao ) ); setDefine( mShaft, 'SHAFT_STEPS', tier.shaft );
		setDefine( mApply, 'USE_AO', tier.ao > 0 ); setDefine( mApply, 'USE_SHAFT', tier.shaft > 0 ); setDefine( mFinal, 'USE_FXAA', tier.msaa === 0 );
	}

	function pass( material, target ) {
		screenTri.material = material;
		renderer.setRenderTarget( target );
		renderer.render( screenTri, cam2d );
	}

	// ---- GPU timer: tells how much headroom there is even when vsync hides it
	const gl = renderer.getContext(), ext = gl.getExtension( 'EXT_disjoint_timer_query_webgl2' ), queries = [];
	const stats = { gpu: 0, raw: 0, cpu: 0, frame: 16.7, scale: 1, tier: '', draws: 0, tris: 0 };
	let live = null, slow = 0, fast = 0, settle = 90, raises = 0, sparse = false, odd = false;

	function timerBegin() { if ( ext && ! live && queries.length < 4 ) { live = gl.createQuery(); gl.beginQuery( ext.TIME_ELAPSED_EXT, live ); } }
	function timerEnd() {
		if ( live ) { gl.endQuery( ext.TIME_ELAPSED_EXT ); queries.push( live ); live = null; }
		while ( queries.length && gl.getQueryParameter( queries[ 0 ], gl.QUERY_RESULT_AVAILABLE ) ) {
			const q = queries.shift(); if ( ! gl.getParameter( ext.GPU_DISJOINT_EXT ) ) { const ms = gl.getQueryParameter( q, gl.QUERY_RESULT ) / 1e6; if ( ms < 400 ) stats.raw = ms, stats.gpu = stats.gpu ? stats.gpu + ( ms - stats.gpu ) * 0.12 : ms; }
			gl.deleteQuery( q );
		}
	}

	// ---- keeps the frame rate: gives up what is seen least first, and takes resolution back carefully
	function giveUp() {
		const step = stats.gpu > 22 || stats.frame > 28 ? 0.18 : 0.1, lower = to => { scale = Math.max( to, scale - step ); };
		if ( tier.msaa > 0 ) tier = { ...tier, msaa: 0 };
		else if ( scale > 0.76 ) lower( 0.75 );
		else if ( tier.ao > 0 ) tier = { ...tier, ao: 0 };
		else if ( scale > tier.minScale + 0.01 ) lower( tier.minScale );
		else if ( ! sparse ) { sparse = true; return; }          // shadows every other picture
		else if ( tier.shaft > 5 ) tier = { ...tier, shaft: 5 };
		else if ( scale > 0.42 ) lower( 0.4 );
		else return;
		allocate();
	}
	function adapt( rdt ) {
		const ms = Math.min( rdt * 1000, 100 ); stats.frame += ( ms - stats.frame ) * 0.08;
		if ( ! auto ) return;
		if ( settle > 0 ) { settle --; return; }
		const late = stats.frame > 18.6, heavy = stats.gpu > 14.5;
		if ( late && ( heavy || ! ext || stats.gpu === 0 ) ) { slow ++; fast = 0; } else if ( ext && stats.gpu > 0 && stats.gpu < 7.5 && ! late ) { fast ++; slow = 0; } else { slow = Math.max( 0, slow - 1 ); fast = 0; }
		if ( slow > 28 ) {
			slow = 0; settle = 50;
			giveUp();
		} else if ( fast > 240 && raises < 6 && scale < 0.99 ) { fast = 0; settle = 90; raises ++; scale = Math.min( 1, scale + 0.1 ); allocate(); }
	}

	const api = {
		noise, stats, uniforms: { time, nearFar, invProj, camWorld, camPos }, grade: mGrade.uniforms, shaft: mShaft.uniforms, wash: wash.value, shocks, lightPos, lightCol,
		focus: { on: 0, dist: 8, range: 9, coc: 9 },
		get depthTexture() { return rtScene.depthTexture; }, get width() { return W; }, get height() { return H; }, get tier() { return tierName; }, get auto() { return auto; },
		moon: null, atmosphere: null,

		setQuality( name, fixedScale ) {
			auto = ! TIERS[ name ] || fixedScale === undefined && auto && name !== 'low' ;
			if ( name === 'auto' || ! TIERS[ name ] ) { name = guessTier( renderer ); auto = true; }
			if ( fixedScale !== undefined ) auto = false;
			tierName = name; tier = TIERS[ name ]; scale = fixedScale !== undefined ? fixedScale : tier.scale; settle = 90; raises = 0; slow = fast = 0; sparse = false;
			if ( outW > 2 ) allocate();
		},

		resize( w, h, dpr = 1 ) {
			let pw = Math.round( w * dpr ), ph = Math.round( h * dpr ); const cap = 2560 * 1440; if ( pw * ph > cap ) { const k = Math.sqrt( cap / ( pw * ph ) ); pw = Math.round( pw * k ); ph = Math.round( ph * k ); }
			if ( pw === outW && ph === outH ) return;
			outW = pw; outH = ph; renderer.setSize( w, h, false ); renderer.setDrawingBufferSize( w, h, pw / w ); allocate(); settle = 60;
		},

		// asks for the shaders of all passes at once, long before the first picture needs them
		prepare() {
			const ask = m => { screenTri.material = m; renderer.compileAsync( screenTri, cam2d ); };
			for ( const m of [ mAO, mAOBlur, mShaft, mShaftBlur, mApply, mDown0, mDown, mUp, mDof, mGrade, mFinal ] ) ask( m );
			setDefine( mGrade, 'USE_DOF', ! mGrade.defines.USE_DOF ); ask( mGrade );
		},

		render( rdt ) {
			const t0 = performance.now();
			adapt( rdt );
			renderer.info.reset();
			timerBegin();
			renderer.autoClear = true;
			renderer.setRenderTarget( rtScene );
			odd = ! odd; renderer.shadowMap.autoUpdate = ! sparse; if ( sparse && odd ) renderer.shadowMap.needsUpdate = true;
			renderer.render( scene, camera );
			renderer.autoClear = false;

			nearFar.value.set( camera.near, camera.far ); invProj.value.copy( camera.projectionMatrixInverse ); camWorld.value.copy( camera.matrixWorld ); camPos.value.setFromMatrixPosition( camera.matrixWorld );
			const depth = rtScene.depthTexture;

			if ( tier.ao > 0 ) {
				const ty = Math.tan( THREE.MathUtils.degToRad( camera.fov ) / 2 ) / camera.zoom;
				mAO.uniforms.tDepth.value = depth; mAO.uniforms.uProj.value.set( ty * camera.aspect, ty ); pass( mAO, rtAO );
				mAOBlur.uniforms.tAO.value = rtAO.texture; pass( mAOBlur, rtAO2 );
				mApply.uniforms.tAO.value = rtAO2.texture;
			}
			if ( tier.shaft > 0 ) {
				const u = mShaft.uniforms, m = api.moon, sh = m && m.castShadow && m.shadow && m.shadow.map;
				u.tDepth.value = depth; u.uHasShadow.value = sh ? 1 : 0;
				if ( sh ) { u.tShadow.value = m.shadow.map.depthTexture; u.uShadowMat.value.copy( m.shadow.matrix ); }
				pass( mShaft, rtShaft );
				mShaftBlur.uniforms.tMap.value = rtShaft.texture; pass( mShaftBlur, rtShaft2 );
				mApply.uniforms.tShaft.value = rtShaft2.texture;
			}
			mApply.uniforms.tScene.value = rtScene.texture; mApply.uniforms.tDepth.value = depth;
			pass( mApply, rtHdr );

			if ( fxScene ) { renderer.setRenderTarget( rtHdr ); renderer.render( fxScene, camera ); }

			mDown0.uniforms.tMap.value = rtHdr.texture; mDown0.uniforms.uTexel.value.set( 1 / W, 1 / H ); pass( mDown0, mips[ 0 ] );
			for ( let i = 1; i < mips.length; i ++ ) { mDown.uniforms.tMap.value = mips[ i - 1 ].texture; mDown.uniforms.uTexel.value.set( 1 / mips[ i - 1 ].width, 1 / mips[ i - 1 ].height ); pass( mDown, mips[ i ] ); }
			for ( let i = mips.length - 1; i > 0; i -- ) { mUp.uniforms.tMap.value = mips[ i ].texture; mUp.uniforms.uTexel.value.set( 1 / mips[ i ].width, 1 / mips[ i ].height ); mUp.uniforms.uAmt.value = 0.78; pass( mUp, mips[ i - 1 ] ); }

			const useDof = api.focus.on > 0.02;
			setDefine( mGrade, 'USE_DOF', useDof );
			if ( useDof ) {
				if ( ! rtDof ) rtDof = rt( W >> 1, H >> 1 );
				const u = mDof.uniforms; u.tHdr.value = rtHdr.texture; u.tDepth.value = depth; u.uTexel.value.set( 1 / ( W >> 1 ), 1 / ( H >> 1 ) ); u.uFocus.value = api.focus.dist; u.uRange.value = api.focus.range; u.uMaxCoc.value = api.focus.coc * H / 1080;
				pass( mDof, rtDof ); mGrade.uniforms.tDof.value = rtDof.texture; mGrade.uniforms.uDof.value = api.focus.on;
			}

			mGrade.uniforms.tHdr.value = rtHdr.texture; mGrade.uniforms.tBloom.value = mips[ 0 ].texture;
			pass( mGrade, rtLdr );
			mFinal.uniforms.tMap.value = rtLdr.texture;
			pass( mFinal, null );
			timerEnd();
			stats.scale = scale; stats.tier = tierName + ( tier.msaa ? '+msaa' : '' ); stats.draws = renderer.info.render.calls; stats.tris = renderer.info.render.triangles;
			stats.cpu += ( performance.now() - t0 - stats.cpu ) * 0.1;
		}
	};
	return api;
}
