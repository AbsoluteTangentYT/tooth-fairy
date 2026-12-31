// GPU particles: every particle is written once when it is born, the vertex shader flies it.
// One draw call for everything: sparks, smoke, feathers, chips, scales, coins, glints.
import * as THREE from 'three';
import { screenMaterial } from './post.js';

export const CELL = { glow: 0, spark: 1, puffA: 2, puffB: 3, feather: 4, chip: 5, star: 6, ring: 7, scale: 8, coin: 9, drop: 10, fiber: 11, claw: 12, tooth: 13, wisp: 14, cut: 15 };

const ATLAS_FRAG = /* glsl */`
varying vec2 vUv;
float h1( vec2 p ){ vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float vn( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( h1( i ), h1( i + vec2( 1, 0 ) ), f.x ), mix( h1( i + vec2( 0, 1 ) ), h1( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float fbm( vec2 p ){ float a = 0.5, s = 0.0; for ( int i = 0; i < 5; i ++ ) { s += a * vn( p ); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float seg( vec2 p, vec2 a, vec2 b ){ vec2 q = p - a, d = b - a; return length( q - d * clamp( dot( q, d ) / dot( d, d ), 0.0, 1.0 ) ); }
float smin( float a, float b, float k ){ float h = clamp( 0.5 + 0.5 * ( b - a ) / k, 0.0, 1.0 ); return mix( b, a, h ) - k * h * ( 1.0 - h ); }
void main(){
	vec2 g = vUv * 4.0, id = floor( g ); int c = int( id.x + id.y * 4.0 + 0.5 );
	vec2 p = ( fract( g ) - 0.5 ) * 2.12; float r = length( p ), an = atan( p.y, p.x );
	float a = 0.0, b = 1.0, H = 0.0;
	if ( c == 0 ) { float k = max( 0.0, 1.0 - r ); a = k * k * ( 0.35 + 0.65 * k ); }
	else if ( c == 1 ) { a = exp( - p.x * p.x * 26.0 ) * smoothstep( 1.0, 0.1, abs( p.y ) ); a = max( a, exp( - r * r * 16.0 ) ); }
	else if ( c == 2 || c == 3 ) {
		float s = c == 2 ? 0.0 : 37.0; vec2 w = vec2( fbm( p * 1.7 + s ), fbm( p * 1.7 + s + 9.0 ) ) - 0.5;
		float f = fbm( p * 2.1 + w * 2.4 + s ); a = smoothstep( 1.0, 0.0, r + ( f - 0.45 ) * 1.05 ); a = a * a * smoothstep( 1.0, 0.7, r );
		H = sqrt( max( 0.0, 1.0 - r * r ) ) * 0.55 + f * 0.42; b = 0.95 + 0.35 * f;
	}
	else if ( c == 4 ) {
		float y = p.y, x0 = 0.16 * sin( y * 1.7 + 0.4 ), x = p.x - x0, t = clamp( ( y + 0.62 ) / 1.52, 0.0, 1.0 );
		float wd = 0.40 * pow( max( sin( 3.14159 * pow( t, 0.8 ) ), 0.0 ), 0.62 ) * ( x > 0.0 ? 0.8 : 1.0 );
		float barb = y - abs( x ) * 0.9, split = smoothstep( 0.62, 0.75, vn( vec2( barb * 9.0, x > 0.0 ? 3.0 : 8.0 ) ) );
		float e = wd * ( 1.0 - split * 0.45 ); a = smoothstep( e, e - 0.05, abs( x ) ) * step( -0.62, y );
		a = max( a, smoothstep( 0.022, 0.008, abs( x ) ) * step( abs( y ), 0.93 ) );
		b = 0.74 + 0.16 * sin( barb * 95.0 ) + 0.3 * smoothstep( 0.03, 0.0, abs( x ) ); H = - abs( x ) * 1.2;
		a = max( a, smoothstep( 0.32, 0.0, length( p - vec2( x0, -0.55 ) ) ) * vn( p * 26.0 ) * 0.8 );
	}
	else if ( c == 5 ) {
		float R = 0.62 + 0.24 * ( vn( vec2( floor( an * 1.6 ) + 5.0, 2.0 ) ) - 0.3 ) + 0.10 * cos( an * 3.0 + 1.0 ); a = smoothstep( R, R - 0.03, r );
		float f = floor( ( an + 3.1416 ) * 1.1 ); H = ( 1.0 - r ) * ( 0.7 + h1( vec2( f, 3.0 ) ) ) * 1.6; b = 0.80 + 0.3 * h1( vec2( f, 7.0 ) );
	}
	else if ( c == 6 ) {
		vec2 q = abs( p ); a = exp( - q.x * 34.0 ) * pow( max( 0.0, 1.0 - q.y ), 2.4 ) + exp( - q.y * 34.0 ) * pow( max( 0.0, 1.0 - q.x ), 2.4 );
		vec2 d = abs( mat2( 0.7071, -0.7071, 0.7071, 0.7071 ) * p ); a += 0.45 * ( exp( - d.x * 60.0 ) * pow( max( 0.0, 1.0 - d.y * 2.2 ), 2.0 ) + exp( - d.y * 60.0 ) * pow( max( 0.0, 1.0 - d.x * 2.2 ), 2.0 ) );
		a += exp( - r * r * 46.0 ); a = min( a, 1.0 );
	}
	else if ( c == 7 ) { a = exp( - pow( ( r - 0.82 ) / 0.05, 2.0 ) ) + 0.35 * exp( - pow( ( r - 0.70 ) / 0.12, 2.0 ) ); a *= smoothstep( 1.0, 0.95, r ); }
	else if ( c == 8 ) {
		float w = 0.52 * pow( max( 0.0, 1.0 - pow( abs( p.y * 1.05 + 0.05 ), 2.4 ) ), 0.8 ) * ( 0.75 - p.y * 0.35 ); a = smoothstep( w, w - 0.05, abs( p.x ) );
		b = 0.7 + 0.3 * sin( p.x * 40.0 ); H = - p.x * p.x * 1.5;
	}
	else if ( c == 9 ) {
		a = smoothstep( 0.93, 0.90, r ); float rim = smoothstep( 0.78, 0.82, r ); b = 0.75 + 0.35 * rim; H = rim * 0.12;
		float tooth = smin( length( ( p - vec2( 0.0, 0.16 ) ) * vec2( 1.0, 1.15 ) ) - 0.30, min( seg( p, vec2( -0.15, 0.0 ), vec2( -0.20, -0.42 ) ), seg( p, vec2( 0.15, 0.0 ), vec2( 0.20, -0.42 ) ) ) - 0.09, 0.12 );
		H += smoothstep( 0.04, -0.06, tooth ) * 0.16; b += 0.2 * smoothstep( 0.02, -0.02, tooth );
	}
	else if ( c == 10 ) { a = smoothstep( 0.62, 0.52, r + 0.08 * sin( an * 3.0 ) ); H = sqrt( max( 0.0, 0.4 - r * r ) ) * 1.4; b = 0.9; }
	else if ( c == 11 ) { float cx = 0.42 * sin( p.y * 3.4 ) * ( 0.5 + 0.5 * p.y ); a = smoothstep( 0.045, 0.012, abs( p.x - cx ) ) * step( abs( p.y ), 0.92 ); b = 0.9; }
	else if ( c == 12 ) { vec2 q = p - vec2( 0.0, -0.95 ); float rr = length( q ), arc = smoothstep( 1.15, 1.45, rr ) * smoothstep( 1.62, 1.50, rr ); a = arc * smoothstep( 0.95, 0.2, abs( p.x ) ); a *= 0.5 + 0.7 * vn( vec2( atan( q.y, q.x ) * 6.0, rr * 26.0 ) ); }
	else if ( c == 13 ) {
		float t = smin( length( ( p - vec2( -0.20, 0.34 ) ) * vec2( 1.0, 0.95 ) ) - 0.34, length( ( p - vec2( 0.20, 0.34 ) ) * vec2( 1.0, 0.95 ) ) - 0.34, 0.12 );
		t = smin( t, seg( p, vec2( -0.26, 0.1 ), vec2( -0.30, -0.66 ) ) - 0.15 + 0.08 * clamp( - p.y, 0.0, 1.0 ), 0.12 ); t = smin( t, seg( p, vec2( 0.26, 0.1 ), vec2( 0.30, -0.66 ) ) - 0.15 + 0.08 * clamp( - p.y, 0.0, 1.0 ), 0.12 );
		a = smoothstep( 0.02, -0.02, t ); H = 1.2 * pow( clamp( - t * 2.4, 0.0, 1.0 ), 0.5 ); b = mix( 0.78, 1.0, smoothstep( -0.5, 0.3, p.y ) );
	}
	else if ( c == 14 ) { vec2 q = p * vec2( 1.0, 0.55 ); float f = fbm( q * vec2( 3.4, 1.4 ) + fbm( q * 2.0 ) * 1.6 ); a = smoothstep( 1.0, 0.1, r + ( f - 0.45 ) * 1.4 ) * smoothstep( 1.0, 0.75, r ); H = f * 0.5; b = 0.9 + 0.4 * f; }
	else { float w = 0.10 * pow( max( 0.0, 1.0 - p.y * p.y ), 1.6 ); a = smoothstep( w, w * 0.2, abs( p.x ) ) + 0.35 * exp( - abs( p.x ) * 16.0 ) * pow( max( 0.0, 1.0 - p.y * p.y ), 2.0 ); a *= smoothstep( 1.0, 0.9, r ); }
	vec2 n = clamp( - vec2( dFdx( H ), dFdy( H ) ) * 34.0, -1.0, 1.0 );
	gl_FragColor = vec4( n * 0.5 + 0.5, clamp( b * 0.7, 0.0, 1.0 ), clamp( a, 0.0, 1.0 ) );
}`;

const VERT = /* glsl */`
attribute vec4 aPos, aVel, aCol, aCol2, aSz, aPh, aMisc;
uniform float uTime, uPix;
varying vec2 vUvA; varying vec4 vCol; varying vec4 vK; varying vec3 vRight, vUp; varying float vThin;
void main(){
	float age = uTime - aPos.w, t = age / aVel.w;
	if ( t < 0.0 || t >= 1.0 ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); return; }
	float G = aPh.x, k = aPh.y, turb = aPh.z, seed = aMisc.y;
	float e = k > 0.01 ? ( 1.0 - exp( - k * age ) ) / k : age;
	vec3 p = aPos.xyz + aVel.xyz * e, vel = aVel.xyz * ( k > 0.01 ? exp( - k * age ) : 1.0 );
	if ( k > 0.01 ) { p.y -= G / k * ( age - e ); vel.y -= G / k * ( 1.0 - exp( - k * age ) ); } else { p.y -= 0.5 * G * age * age; vel.y -= G * age; }
	if ( turb > 0.0 ) {
		vec3 q = p * 0.7 + seed * 31.0; float s = turb * min( age * 1.4, 1.6 );
		p += s * vec3( sin( q.y * 1.7 + age * 2.1 ) + 0.5 * sin( q.z * 3.1 - age * 1.7 ), 0.5 * sin( q.x * 1.9 + age * 1.6 ), cos( q.x * 1.6 + age * 1.9 + seed * 9.0 ) + 0.5 * cos( q.y * 2.7 + age ) );
	}
	if ( aPh.w > -50.0 && p.y < aPh.w ) { float d = aPh.w - p.y; p.y = aPh.w + min( d * 0.32, 0.28 ) * exp( - d * 1.3 ); vel.y = abs( vel.y ) * 0.3; }
	float grow = 1.0 - pow( 1.0 - t, 2.2 ), size = mix( aSz.x, aSz.y, grow );
	float fade = smoothstep( 0.0, max( aMisc.z, 0.001 ), t ) * ( 1.0 - smoothstep( 0.45, 1.0, t ) );
	vec4 mv = viewMatrix * vec4( p, 1.0 );
	float mn = - mv.z * uPix * 1.35, thin = clamp( size / mn, 0.12, 1.0 ); size = max( size, mn );
	vec2 cr = position.xy; vec3 R = vec3( 1.0, 0.0, 0.0 ), Up = vec3( 0.0, 1.0, 0.0 );
	if ( aSz.z > 0.0 ) {
		vec3 vv = ( viewMatrix * vec4( vel, 0.0 ) ).xyz; float l = length( vv.xy ), sp = length( vv );
		vec2 d = l > 1e-5 ? vv.xy / l : vec2( 0.0, 1.0 );
		Up = vec3( d, 0.0 ); R = vec3( d.y, - d.x, 0.0 );
		mv.xy += R.xy * cr.x * size + d * cr.y * ( size + min( l * aSz.z, 9.0 ) );
	} else {
		float a = seed * 6.2831 + aSz.w * age; float c = cos( a ), s = sin( a );
		R = vec3( c, s, 0.0 ); Up = vec3( - s, c, 0.0 );
		if ( aSz.z < 0.0 ) { float tb = cos( age * - aSz.z + seed * 17.0 ); cr.x *= tb; }
		mv.xyz += ( R * cr.x + Up * cr.y ) * size;
	}
	vRight = R; vUp = Up;
	float cell = aMisc.x; vThin = cell == 4.0 ? 0.75 : cell == 2.0 || cell == 3.0 ? 0.15 : 0.0; vUvA = ( vec2( mod( cell, 4.0 ), floor( cell / 4.0 ) ) + 0.5 + position.xy * 0.98 ) * 0.25;
	vCol = vec4( mix( aCol.rgb, aCol2.rgb, t ), aCol.a * fade * thin );
	vK = vec4( aCol2.a, aMisc.w, - mv.z, size );
	gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
varying vec2 vUvA; varying vec4 vCol; varying vec4 vK; varying vec3 vRight, vUp; varying float vThin;
uniform sampler2D tAtlas, tDepth; uniform vec2 uNearFar; uniform vec3 uMoonView, uMoonCol, uAmb;
void main(){
	vec4 t = texture2D( tAtlas, vUvA );
	float a = t.a * vCol.a; if ( a < 0.004 ) discard;
	float d = texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r, z = uNearFar.x * uNearFar.y / ( uNearFar.y - d * ( uNearFar.y - uNearFar.x ) );
	float soft = clamp( ( z - vK.z ) / clamp( vK.w * 0.35, 0.02, 0.9 ) + 0.15, 0.0, 1.0 ); a *= soft * smoothstep( 0.15, 0.7, vK.z );
	if ( a < 0.004 ) discard;
	vec3 c = vCol.rgb;
	if ( vK.y > 0.0 ) {
		vec2 n2 = t.rg * 2.0 - 1.0; vec3 n = normalize( vRight * n2.x + vUp * n2.y + vec3( 0.0, 0.0, 0.55 ) );
		float bk = max( 0.0, - uMoonView.z ), w = max( 0.0, dot( n, uMoonView ) * 0.6 + 0.4 ) + vThin * bk * bk; float sp = pow( max( 0.0, dot( reflect( - uMoonView, n ), vec3( 0.0, 0.0, 1.0 ) ) ), 12.0 );
		c = mix( c, c * ( uAmb + uMoonCol * w ) * t.b * 1.45 + uMoonCol * sp * 0.25 * vK.y, min( vK.y, 1.0 ) );
	}
	gl_FragColor = vec4( c * a, a * ( 1.0 - vK.x ) );
}`;

const MOTE_VERT = /* glsl */`
attribute vec4 aSeed; uniform float uTime, uPix; uniform vec3 uCam; varying vec2 vP; varying float vA, vZ;
void main(){
	vec3 box = vec3( 26.0, 9.0, 26.0 ), p = aSeed.xyz * box + vec3( uTime * 0.21, - uTime * 0.10, uTime * 0.13 ) * ( 0.5 + aSeed.w ) + 0.5 * sin( vec3( 0.31, 0.27, 0.23 ) * uTime + aSeed.wxy * 40.0 );
	vec3 c = vec3( uCam.x, 4.2, uCam.z ); p = mod( p - c, box ) - box * 0.5 + c;
	vec4 mv = viewMatrix * vec4( p, 1.0 ); float s = 0.010 + 0.022 * aSeed.w * aSeed.w; float mn = - mv.z * uPix * 1.2;
	vA = clamp( s / mn, 0.1, 1.0 ) * ( 0.35 + 0.65 * pow( 0.5 + 0.5 * sin( uTime * ( 0.6 + aSeed.x * 2.0 ) + aSeed.y * 60.0 ), 3.0 ) ) * smoothstep( 13.0, 8.0, - mv.z ) * smoothstep( 0.4, 1.6, - mv.z );
	mv.xy += position.xy * max( s, mn ) * 2.0; vP = position.xy * 2.0; vZ = - mv.z; gl_Position = projectionMatrix * mv;
}`;
const MOTE_FRAG = /* glsl */`
varying vec2 vP; varying float vA, vZ; uniform sampler2D tDepth; uniform vec2 uNearFar; uniform vec3 uCol;
void main(){ float r = 1.0 - length( vP ); if ( r <= 0.0 ) discard; float d = texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r;
	if ( uNearFar.x * uNearFar.y / ( uNearFar.y - d * ( uNearFar.y - uNearFar.x ) ) < vZ ) discard; gl_FragColor = vec4( uCol * r * vA, 0.0 ); }`;

export const PREMULT = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

const STRIDE = 28;

export function createParticles( { renderer, fxScene, max = 4096, shared } ) {

	const atlas = new THREE.WebGLRenderTarget( 1024, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 } );
	{
		const m = screenMaterial( ATLAS_FRAG, {} ), g = new THREE.PlaneGeometry( 2, 2 ), mesh = new THREE.Mesh( g, m ); mesh.frustumCulled = false;
		renderer.setRenderTarget( atlas ); renderer.render( mesh, new THREE.OrthographicCamera( - 1, 1, 1, - 1, 0, 1 ) ); renderer.setRenderTarget( null ); m.dispose(); g.dispose();
	}

	const data = new Float32Array( max * STRIDE ); for ( let i = 0; i < max; i ++ ) { data[ i * STRIDE + 3 ] = - 1000; data[ i * STRIDE + 7 ] = 0.001; }
	const buf = new THREE.InstancedInterleavedBuffer( data, STRIDE, 1 ); buf.setUsage( THREE.DynamicDrawUsage );
	const geo = new THREE.InstancedBufferGeometry(); geo.instanceCount = max;
	geo.setAttribute( 'position', new THREE.Float32BufferAttribute( [ - .5, - .5, 0, .5, - .5, 0, .5, .5, 0, - .5, .5, 0 ], 3 ) ); geo.setIndex( [ 0, 1, 2, 0, 2, 3 ] );
	[ 'aPos', 'aVel', 'aCol', 'aCol2', 'aSz', 'aPh', 'aMisc' ].forEach( ( n, i ) => geo.setAttribute( n, new THREE.InterleavedBufferAttribute( buf, 4, i * 4 ) ) );
	const uniforms = { tAtlas: { value: atlas.texture }, tDepth: shared.tDepth, uNearFar: shared.uNearFar, uTime: shared.uTime, uPix: shared.uPix, uMoonView: { value: new THREE.Vector3( 0, 1, 0 ) }, uMoonCol: { value: new THREE.Vector3( 0.55, 0.62, 0.75 ) }, uAmb: { value: new THREE.Vector3( 0.10, 0.12, 0.19 ) } };
	const mesh = new THREE.Mesh( geo, new THREE.ShaderMaterial( { vertexShader: VERT, fragmentShader: FRAG, uniforms, ...PREMULT } ) );
	mesh.frustumCulled = false; mesh.renderOrder = 10; fxScene.add( mesh );

	// floating dust that is always there, wrapped around the camera
	const mg = new THREE.InstancedBufferGeometry(), nm = 420, sd = new Float32Array( nm * 4 ); for ( let i = 0; i < sd.length; i ++ ) sd[ i ] = Math.random();
	mg.instanceCount = nm; mg.setAttribute( 'position', geo.getAttribute( 'position' ) ); mg.setIndex( geo.getIndex() ); mg.setAttribute( 'aSeed', new THREE.InstancedBufferAttribute( sd, 4 ) );
	const moteU = { tDepth: shared.tDepth, uNearFar: shared.uNearFar, uTime: shared.uRealTime, uPix: shared.uPix, uCam: { value: new THREE.Vector3() }, uCol: { value: new THREE.Vector3( 1.0, 1.15, 1.5 ) } };
	const motes = new THREE.Mesh( mg, new THREE.ShaderMaterial( { vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, uniforms: moteU, ...PREMULT } ) );
	motes.frustumCulled = false; motes.renderOrder = 9; fxScene.add( motes );

	let head = 0, dirtyFrom = - 1, dirtyCount = 0, lastDeath = 0;

	return {
		mesh, motes, moteU, uniforms, atlas: atlas.texture,
		// all numbers, no objects: called a few hundred times on a big hit
		add( x, y, z, vx, vy, vz, life, r, g, b, a, r2, g2, b2, additive, s0, s1, stretch, spin, grav, drag, turb, floor, cell, fadeIn, lit, delay ) {
			const o = head * STRIDE, t = shared.uTime.value + delay;
			data[ o ] = x; data[ o + 1 ] = y; data[ o + 2 ] = z; data[ o + 3 ] = t;
			data[ o + 4 ] = vx; data[ o + 5 ] = vy; data[ o + 6 ] = vz; data[ o + 7 ] = life;
			data[ o + 8 ] = r; data[ o + 9 ] = g; data[ o + 10 ] = b; data[ o + 11 ] = a;
			data[ o + 12 ] = r2; data[ o + 13 ] = g2; data[ o + 14 ] = b2; data[ o + 15 ] = additive;
			data[ o + 16 ] = s0; data[ o + 17 ] = s1; data[ o + 18 ] = stretch; data[ o + 19 ] = spin;
			data[ o + 20 ] = grav; data[ o + 21 ] = drag; data[ o + 22 ] = turb; data[ o + 23 ] = floor;
			data[ o + 24 ] = cell; data[ o + 25 ] = Math.random(); data[ o + 26 ] = fadeIn; data[ o + 27 ] = lit;
			if ( dirtyFrom < 0 ) dirtyFrom = head; dirtyCount ++; head = ( head + 1 ) % max;
			if ( t + life > lastDeath ) lastDeath = t + life;
		},
		flush() {
			mesh.visible = lastDeath > shared.uTime.value;
			if ( ! dirtyCount ) return;
			buf.clearUpdateRanges();
			if ( dirtyCount >= max ) buf.addUpdateRange( 0, data.length );
			else { const a = Math.min( dirtyCount, max - dirtyFrom ); buf.addUpdateRange( dirtyFrom * STRIDE, a * STRIDE ); if ( dirtyCount > a ) buf.addUpdateRange( 0, ( dirtyCount - a ) * STRIDE ); }
			buf.needsUpdate = true; dirtyFrom = - 1; dirtyCount = 0;
		},
		clear() { for ( let i = 0; i < max; i ++ ) data[ i * STRIDE + 3 ] = - 1000; dirtyFrom = 0; dirtyCount = max; head = 0; lastDeath = 0; }
	};
}
