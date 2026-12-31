// Solid pieces that fly, bounce and come to rest: enamel shards, porcelain plates, coins.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _a = new THREE.Vector3(), _c = new THREE.Color();

function shardGeometry() {
	const g = new THREE.IcosahedronGeometry( 1, 0 ), p = g.getAttribute( 'position' ), seen = {};
	for ( let i = 0; i < p.count; i ++ ) {
		const k = [ p.getX( i ), p.getY( i ), p.getZ( i ) ].map( v => v.toFixed( 3 ) ).join();
		seen[ k ] = seen[ k ] || [ 0.6 + Math.random() * 0.7, 0.35 + Math.random() * 0.35, 0.7 + Math.random() * 0.8 ];
		p.setXYZ( i, p.getX( i ) * seen[ k ][ 0 ], p.getY( i ) * seen[ k ][ 1 ], p.getZ( i ) * seen[ k ][ 2 ] );
	}
	g.computeVertexNormals(); return g;
}

function plateGeometry() {
	// a curved, thin, broken piece of a mask
	const n = 7, out = [], idx = [], R = 2.2;
	const rim = []; for ( let i = 0; i < n; i ++ ) { const a = i / n * Math.PI * 2, r = 0.65 + 0.5 * Math.abs( Math.sin( i * 2.7 + 1 ) ); rim.push( [ Math.cos( a ) * r, Math.sin( a ) * r ] ); }
	const put = ( x, y, o ) => { const d = Math.sqrt( Math.max( 0, R * R - x * x - y * y ) ) - R; out.push( x, d + o, y ); return out.length / 3 - 1; };
	const tc = put( 0, 0, 0.05 ), bc = put( 0, 0, - 0.05 ), top = rim.map( r => put( r[ 0 ], r[ 1 ], 0.05 ) ), bot = rim.map( r => put( r[ 0 ], r[ 1 ], - 0.05 ) );
	for ( let i = 0; i < n; i ++ ) { const j = ( i + 1 ) % n; idx.push( tc, top[ j ], top[ i ], bc, bot[ i ], bot[ j ], top[ i ], top[ j ], bot[ i ], bot[ i ], top[ j ], bot[ j ] ); }
	let g = new THREE.BufferGeometry(); g.setAttribute( 'position', new THREE.Float32BufferAttribute( out, 3 ) ); g.setIndex( idx ); g = g.toNonIndexed(); g.computeVertexNormals(); return g;
}

function pool( scene, geo, mat, max ) {
	const mesh = new THREE.InstancedMesh( geo, mat, max ); mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.count = 0;
	mesh.instanceMatrix.setUsage( THREE.DynamicDrawUsage ); mesh.setColorAt( 0, _c.set( 0xffffff ) ); scene.add( mesh );
	const items = [];
	return {
		mesh, items,
		add( pos, vel, size, color, life ) {
			if ( items.length >= max ) items.shift();
			items.push( { p: pos.clone(), v: vel.clone(), q: new THREE.Quaternion().setFromAxisAngle( _a.set( Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5 ).normalize(), Math.random() * 6 ), w: new THREE.Vector3( Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5 ).multiplyScalar( 26 ), size, color: new THREE.Color( color ), age: 0, life, rest: false } );
		},
		update( dt, ground, eye ) {
			let n = 0;
			for ( let i = items.length - 1; i >= 0; i -- ) { items[ i ].age += dt; if ( items[ i ].age > items[ i ].life ) items.splice( i, 1 ); }
			for ( const o of items ) {
				if ( ! o.rest && dt > 0 ) {
					o.v.y -= 17 * dt; o.p.addScaledVector( o.v, dt );
					const gy = ground( o.p.x, o.p.z ) + o.size * 0.25;
					if ( o.p.y < gy ) { o.p.y = gy; if ( o.v.y < - 1.2 ) { o.v.y *= - 0.36; o.v.x *= 0.62; o.v.z *= 0.62; o.w.multiplyScalar( 0.55 ); } else { o.v.set( 0, 0, 0 ); o.rest = true; } }
					const l = o.w.length(); if ( l > 0.01 && ! o.rest ) o.q.premultiply( _q.setFromAxisAngle( _a.copy( o.w ).multiplyScalar( 1 / l ), l * dt ) );
				}
				const near = eye ? THREE.MathUtils.clamp( ( o.p.distanceTo( eye ) - o.size - 0.5 ) / 0.8, 0, 1 ) : 1;   // never a wall in front of the lens
				const k = Math.min( 1, ( o.life - o.age ) / 0.6 ) * near;
				mesh.setMatrixAt( n, _m.compose( _p.copy( o.p ), o.q, _s.setScalar( o.size * k ) ) ); mesh.setColorAt( n, o.color ); n ++;
			}
			mesh.count = n; if ( n ) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
		},
		clear() { items.length = 0; mesh.count = 0; }
	};
}

export function createDebris( { scene } ) {
	const enamel = new THREE.MeshStandardMaterial( { color: 0xffffff, roughness: 0.32, metalness: 0, flatShading: true } );
	const porcelain = new THREE.MeshStandardMaterial( { color: 0xffffff, roughness: 0.18, metalness: 0, side: THREE.DoubleSide } );
	const silver = new THREE.MeshStandardMaterial( { color: 0xffffff, roughness: 0.28, metalness: 0.9 } );
	const pools = { shard: pool( scene, shardGeometry(), enamel, 90 ), plate: pool( scene, plateGeometry(), porcelain, 48 ), coin: pool( scene, new THREE.CylinderGeometry( 1, 1, 0.16, 20 ), silver, 40 ) };
	return {
		pools,
		add( kind, ...a ) { pools[ kind ].add( ...a ); },
		update( dt, ground, eye ) { for ( const k in pools ) if ( pools[ k ].items.length || pools[ k ].mesh.count ) pools[ k ].update( dt, ground, eye ); },
		clear() { for ( const k in pools ) pools[ k ].clear(); }
	};
}
