// Ribbon behind a blade: remembers where the blade was, all along its length, and lays a smooth sheet through it.
// A sample is the whole edge from root to point, so a hook leaves the shape of a hook.
import * as THREE from 'three';
import { PREMULT } from './particles.js';

const SEG = 52, KEEP = 40;

const VERT = /* glsl */`
attribute vec3 aInfo, aEdge; varying vec3 vI, vE; varying float vZ;
void main(){ vI = aInfo; vE = aEdge; vec4 mv = viewMatrix * vec4( position, 1.0 ); vZ = - mv.z; gl_Position = projectionMatrix * mv; }`;
const FRAG = /* glsl */`
varying vec3 vI, vE; varying float vZ;
uniform sampler2D tDepth, tNoise; uniform vec2 uNearFar; uniform vec3 uCol, uCol2; uniform float uPower, uDark, uRot, uCut;
void main(){
	float d = texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r, z = uNearFar.x * uNearFar.y / ( uNearFar.y - d * ( uNearFar.y - uNearFar.x ) );
	float soft = clamp( ( z - vZ ) / 0.25 + 0.4, 0.0, 1.0 ) * smoothstep( 0.3, 1.4, vZ ); if ( soft <= 0.0 ) discard;
	float u = vI.x, v = vI.y;
	float s1 = textureLod( tNoise, vec2( vI.z * 0.035, v * 1.9 ), 0.0 ).r, s2 = textureLod( tNoise, vec2( vI.z * 0.09 + 0.3, v * 5.3 ), 0.0 ).g;
	float str = smoothstep( 0.28, 0.75, s1 * 0.6 + s2 * 0.5 );
	// no straight ends: it swells out of nothing, thins out to a point, and lets go of the blade once the cut is over
	float grow = smoothstep( 0.0, 1.3, vE.y ), loose = smoothstep( 0.0, 1.0, ( vE.z + 0.001 ) / max( uCut, 0.001 ) );
	float fade = pow( 1.0 - u, 1.35 ) * vE.x * grow * loose;
	float root = 0.55 * u + 0.10 * ( 1.0 - grow );
	float body = smoothstep( root, root + 0.5, v ) * smoothstep( 1.0, 0.985, v );
	float ero = smoothstep( u * 1.05 - 0.15, u * 1.05 + 0.25, 0.25 + 0.75 * str + 0.25 * v );
	float tip = exp( - pow( ( v - 0.955 ) / 0.028, 2.0 ) ), lead = exp( - u * 7.0 );
	float a = body * ( 0.14 + 0.60 * str * v ) * ero * fade + tip * fade * 0.95 + lead * body * fade * 0.30;
	vec3 c = mix( uCol2, uCol, clamp( pow( 1.0 - u, 2.2 ) * 0.8 + tip * 0.6, 0.0, 1.0 ) );
	// what is rotten leaves dirt in the air
	float dirt = uRot * body * fade * smoothstep( 0.42, 0.66, s2 * 0.65 + s1 * 0.4 ) * ( 1.0 - 0.8 * tip );
	a *= soft; dirt *= soft * 0.7;
	gl_FragColor = vec4( c * a * uPower * ( 1.0 - 0.6 * dirt ) + vec3( 0.070, 0.040, 0.016 ) * dirt, clamp( a * uDark + dirt, 0.0, 0.85 ) );
}`;

const indices = {};
function indexFor( K ) {
	if ( indices[ K ] ) return indices[ K ];
	const a = new Uint16Array( SEG * ( K - 1 ) * 6 ); let o = 0;
	for ( let s = 0; s < SEG; s ++ ) for ( let k = 0; k < K - 1; k ++ ) { const i = s * K + k, j = i + K; a.set( [ i, i + 1, j, i + 1, j + 1, j ], o ); o += 6; }
	return ( indices[ K ] = new THREE.BufferAttribute( a, 1 ) );
}

export function createTrails( { fxScene, noise, shared } ) {
	const all = [], pool = [];
	const cr = ( a, b, c, d, t ) => 0.5 * ( 2 * b + ( c - a ) * t + ( 2 * a - 5 * b + 4 * c - d ) * t * t + ( 3 * b - a - 3 * c + d ) * t * t * t );

	// edge: how many points one sample of the blade has
	function create( { color = 0xffffff, color2 = 0x6f8cff, life = 0.18, power = 1.6, dark = 0.12, edge = 2 } = {} ) {
		const K = edge, W = K * 3, S = W + 3, verts = ( SEG + 1 ) * K, attr = () => new THREE.BufferAttribute( new Float32Array( verts * 3 ), 3 ).setUsage( THREE.DynamicDrawUsage );
		const pos = attr(), info = attr(), ends = attr();
		const geo = new THREE.BufferGeometry(); geo.setAttribute( 'position', pos ); geo.setAttribute( 'aInfo', info ); geo.setAttribute( 'aEdge', ends ); geo.setIndex( indexFor( K ) );
		const uniforms = { tDepth: shared.tDepth, uNearFar: shared.uNearFar, tNoise: { value: noise }, uCol: { value: new THREE.Color( color ) }, uCol2: { value: new THREE.Color( color2 ) }, uPower: { value: power }, uDark: { value: dark }, uRot: { value: 0 }, uCut: { value: 0 } };
		const mesh = new THREE.Mesh( geo, new THREE.ShaderMaterial( { vertexShader: VERT, fragmentShader: FRAG, uniforms, ...PREMULT, side: THREE.DoubleSide } ) );
		mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false; fxScene.add( mesh );
		// each sample: the edge from root to point, then time, way, strength. The newest is the first
		const ring = new Float32Array( KEEP * S ); let n = 0, on = false, dist = 0, from = 0, ended = 0;

		const trail = {
			mesh, uniforms, life,
			get idle() { return ! on && n < 2; },
			set( o ) { if ( o.color !== undefined ) uniforms.uCol.value.set( o.color ); if ( o.color2 !== undefined ) uniforms.uCol2.value.set( o.color2 ); if ( o.power !== undefined ) uniforms.uPower.value = o.power; if ( o.life !== undefined ) trail.life = o.life; if ( o.dark !== undefined ) uniforms.uDark.value = o.dark; if ( o.rot !== undefined ) uniforms.uRot.value = o.rot; return trail; },
			push( b, t ) { if ( b && t ) trail.lay( [ b, t ], 1 ); },
			lay( p, strength = 1 ) {
				const t = p[ K - 1 ]; if ( ! t || ! ( t.x === t.x ) || ! ( p[ 0 ].x === p[ 0 ].x ) ) return;
				const now = shared.uTime.value; if ( ! on ) { n = 0; on = true; from = dist; }
				const again = n > 0 && now - ring[ W ] < 0.0005;
				if ( n ) dist += Math.hypot( t.x - ring[ W - 3 ], t.y - ring[ W - 2 ], t.z - ring[ W - 1 ] );
				if ( ! again ) { ring.copyWithin( S, 0, ( KEEP - 1 ) * S ); n = Math.min( KEEP, n + 1 ); }
				for ( let k = 0; k < K; k ++ ) { ring[ k * 3 ] = p[ k ].x; ring[ k * 3 + 1 ] = p[ k ].y; ring[ k * 3 + 2 ] = p[ k ].z; }
				ring[ W ] = now; ring[ W + 1 ] = dist; ring[ W + 2 ] = strength;
			},
			stop() { if ( on ) ended = shared.uTime.value; on = false; },
			clear() { n = 0; on = false; mesh.visible = false; },
			update() {
				const now = shared.uTime.value, L = trail.life;
				while ( n > 0 && now - ring[ ( n - 1 ) * S + W ] > L * 1.6 ) n --;
				if ( n < 2 || now - ring[ W ] > L ) { mesh.visible = false; if ( ! on ) n = 0; return; }
				mesh.visible = true; uniforms.uCut.value = on ? 0 : Math.min( 1.6, ( now - ended ) * 14 );
				const P = pos.array, I = info.array, E = ends.array; let w = 0;
				for ( let s = 0; s <= SEG; s ++ ) {
					const f = s / SEG * ( n - 1 ), i = Math.min( n - 2, Math.floor( f ) ), t = f - i, i0 = Math.max( 0, i - 1 ) * S, i1 = i * S, i2 = ( i + 1 ) * S, i3 = Math.min( n - 1, i + 2 ) * S;
					const mid = o => ring[ i1 + o ] + ( ring[ i2 + o ] - ring[ i1 + o ] ) * t, ds = mid( W + 1 ), st = mid( W + 2 ), u = Math.min( 1, Math.max( 0, ( now - mid( W ) ) / L ) );
					for ( let k = 0; k < K; k ++, w += 3 ) {
						for ( let c = 0; c < 3; c ++ ) { const o = k * 3 + c; P[ w + c ] = cr( ring[ i0 + o ], ring[ i1 + o ], ring[ i2 + o ], ring[ i3 + o ], t ); }
						I[ w ] = u; I[ w + 1 ] = k / ( K - 1 ); I[ w + 2 ] = ds; E[ w ] = st; E[ w + 1 ] = ds - from; E[ w + 2 ] = ring[ W + 1 ] - ds;
					}
				}
				pos.needsUpdate = info.needsUpdate = ends.needsUpdate = true;
			}
		};
		all.push( trail );
		return trail;
	}

	// one cut, then it goes back on the shelf: nothing is thrown away and nothing piles up
	function take( o ) {
		let t = pool.find( t => ! t.taken && t.idle );
		if ( ! t ) { t = create( o ); pool.push( t ); const stop = t.stop; t.stop = () => { stop(); t.taken = false; }; }
		t.taken = true; t.clear(); return t.set( { color: 0xffffff, color2: 0x6f8cff, life: 0.18, power: 1.6, dark: 0.12, rot: 0, ...o } );
	}

	return { create, take, all, update() { for ( const t of all ) t.update(); }, clear() { for ( const t of all ) { t.clear(); t.taken = false; } } };
}
