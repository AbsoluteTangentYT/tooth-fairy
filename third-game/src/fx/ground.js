// Marks on the ground, projected onto whatever the camera sees there (so they follow every fold of the linen).
import * as THREE from 'three';
import { PREMULT } from './particles.js';

export const MARK = { ring: 0, warn: 1, crack: 2, stain: 3 };

const VERT = /* glsl */`
attribute vec4 iA, iB, iC, iD;
varying vec4 vA, vB, vC, vD; varying vec3 vRay;
void main(){
	vA = iA; vB = iB; vC = iC; vD = iD;
	vec3 wp = iA.xyz + position * vec3( iA.w * 1.06, iD.z, iA.w * 1.06 );
	vRay = wp - cameraPosition;
	gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );
}`;

const FRAG = /* glsl */`
varying vec4 vA, vB, vC, vD; varying vec3 vRay;
uniform sampler2D tDepth, tNoise; uniform vec2 uNearFar; uniform float uTime; uniform vec3 uCamDir;
float h1( vec2 p ){ vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
void main(){
	float d = texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r, z = uNearFar.x * uNearFar.y / ( uNearFar.y - d * ( uNearFar.y - uNearFar.x ) );
	vec3 wp = cameraPosition + vRay * ( z / dot( vRay, uCamDir ) );
	vec3 q = wp - vA.xyz; float R = vA.w; if ( abs( q.x ) > R * 1.05 || abs( q.z ) > R * 1.05 || abs( q.y ) > vD.z ) discard;
	float flatten = 1.0 - smoothstep( vD.z * 0.35, vD.z, abs( q.y ) );
	float age = uTime - vB.x, t = clamp( age / vB.y, 0.0, 1.0 ), seed = vB.w; int kind = int( vB.z + 0.5 );
	float r = length( q.xz ), an = atan( q.z, q.x );
	vec4 n = textureLod( tNoise, q.xz * 0.16 + seed * 7.3, 0.0 ), n2 = textureLod( tNoise, q.xz * 0.55 + seed * 3.1, 0.0 );
	vec3 col = vC.rgb; float pw = vC.a, glow = 0.0, dark = 0.0;
	if ( kind == 0 ) {
		float f = vD.w > 0.5 ? t : 1.0 - pow( 1.0 - t, 2.4 ), front = f * R, x = r - front;
		float w = 0.16 + 0.05 * R * f;
		glow = exp( - x * x / ( w * w * 0.18 ) ) * 1.5 + ( x < 0.0 ? exp( x / ( w * 2.6 ) ) * ( 0.10 + 0.55 * smoothstep( 0.35, 0.75, n2.r ) ) : 0.0 );
		float rays = smoothstep( 0.40, 0.72, textureLod( tNoise, vec2( an * 0.9549 + seed, r * 0.05 - f ), 0.0 ).g ); glow *= 0.55 + 0.75 * rays;
		float end = vD.w > 0.5 ? 1.0 - smoothstep( 0.92, 1.0, t ) : pow( 1.0 - t, 1.3 ); glow *= end; dark = glow * 0.10;
	} else if ( kind == 1 ) {
		float w = 0.045 + R * 0.012, edge = exp( - pow( ( r - R * 0.965 ) / w, 2.0 ) ), pulse = 0.75 + 0.25 * sin( age * 16.0 );
		float fill = smoothstep( R * t + 0.05, R * t - 0.30, r ) * step( r, R * 0.965 ), lead = exp( - pow( ( r - R * 0.965 * t ) / ( w * 1.3 ), 2.0 ) );
		float tick = smoothstep( 0.72, 0.90, sin( an * 12.0 + age * 1.5 ) ) * exp( - pow( ( r - R * 0.86 ) / ( R * 0.06 ), 2.0 ) );
		glow = ( edge * pulse + fill * ( 0.09 + 0.10 * n2.g ) + lead * 0.8 + tick * 0.5 ) * smoothstep( 0.0, 0.08, t ); dark = ( fill * 0.35 + edge * 0.35 );
		float gone = 1.0 - smoothstep( 0.96, 1.0, t ); glow *= gone; dark *= gone;
	} else if ( kind == 2 ) {
		float web = 0.0;
		for ( int i = 0; i < 9; i ++ ) {
			float a0 = ( float( i ) + h1( vec2( float( i ), seed ) ) * 0.8 ) * 0.6981, len = R * ( 0.45 + 0.55 * h1( vec2( seed, float( i ) + 3.0 ) ) );
			float da = an - a0 + ( n.r - 0.5 ) * 1.3 + ( n2.g - 0.5 ) * 0.35; da = mod( da + 3.14159, 6.28318 ) - 3.14159;
			float wd = 0.055 * ( 1.0 - r / len ) * ( 0.6 + R * 0.25 ); web = max( web, smoothstep( wd, wd * 0.2, abs( da ) * r ) * step( r, len ) );
		}
		float hole = smoothstep( R * 0.20, R * 0.06, r + ( n2.r - 0.5 ) * R * 0.2 ); dark = max( web, hole ) * 0.85 + smoothstep( R, 0.0, r ) * 0.25;
		float out1 = 1.0 - smoothstep( 0.7, 1.0, t ); dark *= out1; glow = max( web, hole * 0.6 ) * exp( - age * 2.6 );
	} else {
		// rot soaks into the linen: ragged, matt, with a darker tide line
		float grow = 1.0 - pow( 1.0 - clamp( age / min( vB.y * 0.4, 2.5 ), 0.0, 1.0 ), 2.0 ), rr = r / ( R * ( 0.30 + 0.70 * grow ) ) + ( n.r - 0.5 ) * 0.9 + ( n2.g - 0.5 ) * 0.55;
		float wet = smoothstep( 0.86, 0.50, rr ), tide = wet * smoothstep( 0.42, 0.74, rr ), a = ( wet * 0.42 + tide * 0.34 ) * ( 1.0 - smoothstep( 0.70, 1.0, t ) ) * smoothstep( 0.0, 0.05, t ) * pw * flatten;
		if ( a < 0.004 ) discard; gl_FragColor = vec4( col * a, a ); return;
	}
	glow *= flatten * pw; dark *= flatten; if ( glow + dark < 0.003 ) discard;
	gl_FragColor = vec4( col * glow, clamp( dark, 0.0, 0.9 ) );
}`;

export function createGround( { fxScene, noise, shared, max = 80 } ) {
	const box = new THREE.BoxGeometry( 2, 2, 2 ), geo = new THREE.InstancedBufferGeometry(); geo.setIndex( box.getIndex() ); geo.setAttribute( 'position', box.getAttribute( 'position' ) );
	const attr = [ 'iA', 'iB', 'iC', 'iD' ].map( n => { const a = new THREE.InstancedBufferAttribute( new Float32Array( max * 4 ), 4 ); a.setUsage( THREE.DynamicDrawUsage ); geo.setAttribute( n, a ); return a; } );
	const uniforms = { tDepth: shared.tDepth, tNoise: { value: noise }, uNearFar: shared.uNearFar, uTime: shared.uTime, uCamDir: { value: new THREE.Vector3( 0, 0, - 1 ) } };
	const mesh = new THREE.Mesh( geo, new THREE.ShaderMaterial( { vertexShader: VERT, fragmentShader: FRAG, uniforms, ...PREMULT, side: THREE.BackSide } ) );
	mesh.frustumCulled = false; mesh.renderOrder = 1; geo.instanceCount = 0; fxScene.add( mesh );
	const live = [];

	return {
		mesh, uniforms, live,
		add( kind, x, y, z, radius, life, r, g, b, power, { height = 0.7, linear = false, delay = 0 } = {} ) {
			if ( kind === MARK.stain ) { let c = 0, old = - 1; for ( let i = 0; i < live.length; i ++ ) if ( live[ i ].kind === kind ) { c ++; if ( old < 0 ) old = i; } if ( c >= 24 ) live.splice( old, 1 ); }
			if ( live.length >= max ) { let k = live.findIndex( m => m.kind === MARK.stain ); if ( k < 0 ) { k = 0; for ( let i = 1; i < live.length; i ++ ) if ( live[ i ].t0 + live[ i ].life < live[ k ].t0 + live[ k ].life ) k = i; } live.splice( k, 1 ); }
			const m = { kind, x, y, z, radius, life, r, g, b, power, height, linear, t0: shared.uTime.value + delay, seed: Math.random() }; live.push( m ); return m;
		},
		update() {
			const t = shared.uTime.value; let n = 0;
			for ( let i = live.length - 1; i >= 0; i -- ) if ( t > live[ i ].t0 + live[ i ].life ) live.splice( i, 1 );
			for ( const m of live ) {
				if ( t < m.t0 ) continue;
				attr[ 0 ].setXYZW( n, m.x, m.y, m.z, m.radius ); attr[ 1 ].setXYZW( n, m.t0, m.life, m.kind, m.seed ); attr[ 2 ].setXYZW( n, m.r, m.g, m.b, m.power ); attr[ 3 ].setXYZW( n, 0, 0, m.height, m.linear ? 1 : 0 ); n ++;
			}
			geo.instanceCount = n; mesh.visible = n > 0; if ( n ) for ( const a of attr ) a.needsUpdate = true;
		},
		dry( s ) { const t = shared.uTime.value; for ( const m of live ) if ( m.kind === MARK.stain ) m.life = Math.min( m.life, t - m.t0 + s ); },
		// does x,z lie in something that has soaked in?
		foul( x, z ) { const t = shared.uTime.value; return live.some( m => m.kind === MARK.stain && t > m.t0 + 0.4 && t < m.t0 + m.life * 0.8 && Math.hypot( m.x - x, m.z - z ) < m.radius * 0.62 ); },
		clear() { live.length = 0; }
	};
}
