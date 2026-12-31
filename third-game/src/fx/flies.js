// Flies. Small, black and matt: they find whatever has gone bad, and lift off when somebody comes near.
// One draw call, flown by the vertex shader; a swarm belongs to a place, not to a fly.
import * as THREE from 'three';
import { PREMULT } from './particles.js';

const SPOTS = 8, EACH = 7;

const VERT = /* glsl */`
attribute vec4 aSeed; attribute float aSpot;
uniform vec4 uSpot[ ${ SPOTS } ], uFly[ ${ SPOTS } ]; uniform float uTime, uPix;
varying vec2 vP; varying float vA, vZ;
vec3 path( float t, vec4 s ){
	return vec3( sin( t * 2.3 + s.x * 40.0 ) + 0.55 * sin( t * 5.9 + s.y * 31.0 ), sin( t * 1.7 + s.z * 27.0 ) * 0.7 + 0.5 * sin( t * 4.7 + s.x * 19.0 ), cos( t * 2.0 + s.y * 23.0 ) + 0.55 * cos( t * 6.7 + s.z * 11.0 ) ) * 0.62;
}
void main(){
	int i = int( aSpot + 0.5 ); vec4 sp = uSpot[ i ], k = uFly[ i ];
	float there = smoothstep( aSeed.w - 0.12, aSeed.w + 0.02, sp.w );
	if ( there <= 0.0 ) { gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); return; }
	float t = uTime * ( 0.8 + 0.7 * aSeed.x ) + aSeed.y * 50.0, sit = smoothstep( 0.45, 0.75, sin( t * 0.43 + aSeed.z * 30.0 ) ) * ( 1.0 - k.z );
	vec3 o = path( t, aSeed ), o2 = path( t + 0.02, aSeed ), wide = vec3( k.x, k.y, k.x ) * ( 0.45 + 0.75 * aSeed.y ) * ( 1.0 - 0.8 * sit );
	vec3 p = sp.xyz + o * wide + vec3( 0.0, k.y * ( 1.0 - 0.75 * sit ), 0.0 ), q = p + ( o2 - o ) * wide;
	vec4 mv = viewMatrix * vec4( p, 1.0 ), mw = viewMatrix * vec4( q, 1.0 );
	vec2 d = mw.xy - mv.xy; float l = length( d ); d = l > 1e-6 ? d / l : vec2( 0.0, 1.0 );
	float s = 0.036 + 0.016 * aSeed.z, mn = - mv.z * uPix * 2.0; vA = there * clamp( s / mn, 0.45, 1.0 ); s = max( s, mn );
	vP = position.xy * 2.0; mv.xy += ( vec2( d.y, - d.x ) * position.x + d * position.y ) * 2.0 * s; vZ = - mv.z;
	gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
varying vec2 vP; varying float vA, vZ; uniform sampler2D tDepth; uniform vec2 uNearFar;
void main(){
	float d = texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r;
	if ( uNearFar.x * uNearFar.y / ( uNearFar.y - d * ( uNearFar.y - uNearFar.x ) ) < vZ - 0.05 ) discard;
	float body = smoothstep( 1.0, 0.7, length( vP * vec2( 2.1, 1.15 ) ) ), wing = smoothstep( 1.0, 0.2, length( ( abs( vP ) - vec2( 0.5, 0.0 ) ) * vec2( 2.0, 2.6 ) + vec2( 0.0, vP.y * 0.4 ) ) ) * 0.34;
	float a = max( body, wing ) * vA * smoothstep( 0.4, 1.2, vZ ); if ( a < 0.01 ) discard;
	gl_FragColor = vec4( vec3( 0.010, 0.008, 0.006 ) * a, a );
}`;

export function createFlies( { fxScene, shared } ) {
	const quad = new THREE.PlaneGeometry( 1, 1 ), geo = new THREE.InstancedBufferGeometry(); geo.setIndex( quad.getIndex() ); geo.setAttribute( 'position', quad.getAttribute( 'position' ) );
	const n = SPOTS * EACH, seed = new Float32Array( n * 4 ), spot = new Float32Array( n );
	for ( let i = 0; i < n; i ++ ) { spot[ i ] = i % SPOTS; for ( let c = 0; c < 3; c ++ ) seed[ i * 4 + c ] = Math.random(); seed[ i * 4 + 3 ] = ( Math.floor( i / SPOTS ) + 0.5 ) / EACH; }
	geo.setAttribute( 'aSeed', new THREE.InstancedBufferAttribute( seed, 4 ) ); geo.setAttribute( 'aSpot', new THREE.InstancedBufferAttribute( spot, 1 ) ); geo.instanceCount = n;
	const uSpot = Array.from( { length: SPOTS }, () => new THREE.Vector4() ), uFly = Array.from( { length: SPOTS }, () => new THREE.Vector4( 0.4, 0.3, 0, 0 ) );
	const mesh = new THREE.Mesh( geo, new THREE.ShaderMaterial( { vertexShader: VERT, fragmentShader: FRAG, ...PREMULT, side: THREE.DoubleSide, uniforms: { uSpot: { value: uSpot }, uFly: { value: uFly }, uTime: shared.uTime, uPix: shared.uPix, tDepth: shared.tDepth, uNearFar: shared.uNearFar } } ) );
	mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false; fxScene.add( mesh );
	const slots = uSpot.map( () => ( { key: null, seen: false, k: 0 } ) );

	return {
		mesh,
		begin() { for ( const s of slots ) s.seen = false; },
		// key: who they belong to. many 0..1, wide and high in metres, scared 0..1
		at( key, x, y, z, many, wide = 0.42, high = 0.34, scared = 0 ) {
			let i = slots.findIndex( s => s.key === key ); if ( i < 0 ) i = slots.findIndex( s => s.key === null ); if ( i < 0 ) return;
			const s = slots[ i ]; s.key = key; s.seen = true; s.want = many; uSpot[ i ].x = x; uSpot[ i ].y = y; uSpot[ i ].z = z;
			const f = uFly[ i ]; if ( s.k <= 0 ) f.z = 0; f.z += ( scared - f.z ) * 0.12; f.x = wide * ( 1 + 1.3 * f.z ); f.y = high * ( 1 + 1.6 * f.z );
		},
		end( dt ) {
			let any = false;
			for ( let i = 0; i < SPOTS; i ++ ) { const s = slots[ i ], to = s.seen ? s.want : 0; s.k += Math.max( - dt * 1.2, Math.min( dt * 0.8, to - s.k ) ); if ( ! s.seen && s.k <= 0.001 ) { s.key = null; s.k = 0; } uSpot[ i ].w = s.k; any = any || s.k > 0.01; }
			mesh.visible = any;
		},
		clear() { for ( let i = 0; i < SPOTS; i ++ ) { slots[ i ].key = null; slots[ i ].k = 0; uSpot[ i ].w = 0; } mesh.visible = false; }
	};
}
