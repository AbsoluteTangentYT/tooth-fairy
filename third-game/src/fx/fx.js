// Everything that flashes, flies, glows and shakes the picture. One object: game.fx.
import * as THREE from 'three';
import { createRenderer, createPost, MOODS } from './post.js';
import { createParticles, CELL } from './particles.js';
import { createGround, MARK } from './ground.js';
import { createTrails } from './trails.js';
import { createDebris } from './debris.js';
import { createFlies } from './flies.js';
import { wireFX } from './wire.js';

const TAU = Math.PI * 2, rnd = ( a = 1, b ) => b === undefined ? Math.random() * a : a + Math.random() * ( b - a );
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3(), _t = new THREE.Vector3(), _c = new THREE.Color(), _c2 = new THREE.Color(), _col = [ 1, 1, 1 ];
const UP = new THREE.Vector3( 0, 1, 0 ), FAR_DOWN = - 100;

export function createFX( game ) {

	const { scene, camera, canvas } = game;
	const params = game.params || new URLSearchParams( location.search );
	const renderer = game.renderer || createRenderer( canvas );
	game.renderer = renderer;

	const fxScene = new THREE.Scene(); fxScene.matrixWorldAutoUpdate = true;
	const post = createPost( { renderer, scene, camera, fxScene } );
	const wanted = params.get( 'q' ) || ( game.settings && game.settings.quality ) || 'auto', fixed = params.get( 'scale' );
	post.setQuality( wanted, fixed ? + fixed : undefined ); game.quality = post.tier;
	const shared = { tDepth: { value: null }, uNearFar: post.uniforms.nearFar, uTime: { value: 0 }, uRealTime: { value: 0 }, uPix: { value: 0.001 } };
	const parts = createParticles( { renderer, fxScene, max: 4096, shared } );
	const ground = createGround( { fxScene, noise: post.noise, shared } );
	const trails = createTrails( { fxScene, noise: post.noise, shared } );
	const debris = createDebris( { scene } );
	const flies = createFlies( { fxScene, shared } );

	const groundY = ( x, z ) => { const w = game.world; const y = w ? ( w.heightAt ? w.heightAt( x, z ) : w.groundY ? w.groundY( x, z ) : 0 ) : 0; return y === y ? y || 0 : 0; };

	// ------------------------------------------------------------ flash lights (constant number: nothing recompiles; every one of them costs every pixel, so only one on a weak card)
	const lamps = ( post.tier === 'low' ? [ 0 ] : [ 0, 1, 2 ] ).map( () => { const l = new THREE.PointLight( 0xffffff, 0, 16, 2 ); l.position.set( 0, - 50, 0 ); scene.add( l ); return { l, I: 0, t: 1, life: 1, follow: null }; } );

	function light( pos, color = 0xffffff, intensity = 1, time = 0.25, follow = null ) {
		if ( ! pos ) return null;
		let k = lamps[ 0 ]; for ( const o of lamps ) if ( ( 1 - o.t / o.life ) * o.I < ( 1 - k.t / k.life ) * k.I ) k = o;
		k.l.position.copy( pos ); k.l.color.set( color ); k.I = Math.min( intensity > 8 ? intensity / 25 : intensity, 4 ) * 13; k.t = 0; k.life = Math.max( 0.02, time ); k.follow = follow; return k;
	}

	// ------------------------------------------------------------ rot: how much of the good colour is gone from what comes out of her. Matt, never a light
	const sick = () => game.rot ? game.rot.her || 0 : 0, _m = [ 0, 0, 0 ];
	const spoil = ( r, g, b, k, r2 = 0.34, g2 = 0.255, b2 = 0.17 ) => { _m[ 0 ] = r + ( r2 - r ) * k; _m[ 1 ] = g + ( g2 - g ) * k; _m[ 2 ] = b + ( b2 - b ) * k; return _m; };
	const enamel = () => _c.set( 0xf6f1e8 ).lerp( _c2.set( Math.random() < 0.5 ? 0x8a5c22 : 0x3a2412 ), clamp01( sick() * 1.5 - rnd( 0.55 ) ) ).getHex();

	// ------------------------------------------------------------ particle helpers
	const tint = ( color, k = 1 ) => { _c.set( color ); _col[ 0 ] = _c.r * k; _col[ 1 ] = _c.g * k; _col[ 2 ] = _c.b * k; return _col; };
	function cone( dir, spread, out = _d ) {
		// random direction around dir; spread 0 = straight, 1 = half sphere, 2 = everywhere
		out.set( rnd( - 1, 1 ), rnd( - 1, 1 ), rnd( - 1, 1 ) ); if ( out.lengthSq() < 0.01 ) out.y = 1; out.normalize();
		if ( dir && spread < 2 ) out.multiplyScalar( spread ).add( dir ).normalize(); return out;
	}
	const count = ( n, power ) => Math.max( 1, Math.round( n * power ) );

	function streaks( p, dir, n, spread, v0, v1, r, g, b, size = 0.02, life = 0.45, stretch = 0.035, grav = 14, drag = 1.4 ) {
		const fl = groundY( p.x, p.z ) + 0.02;
		for ( let i = 0; i < n; i ++ ) { const d = cone( dir, spread ), v = rnd( v0, v1 ), k = rnd( 0.6, 1.3 );
			parts.add( p.x, p.y, p.z, d.x * v, d.y * v + 0.6, d.z * v, life * rnd( 0.45, 1.3 ), r * k, g * k, b * k, 1, r * 0.5, g * 0.18, b * 0.10, 1, size * rnd( 0.7, 1.5 ), size * 0.4, stretch, 0, grav, drag, 0, fl, CELL.spark, 0.0, 0, 0 ); }
	}
	function puffs( p, n, { r = 0.55, g = 0.6, b = 0.74, a = 0.4, s0 = 0.25, s1 = 1.1, life = 0.9, v = 1, up = 0.4, spread = 0.2, dir = null, lit = 1, drag = 2.4, turb = 0.12, add = 0 } = {} ) {
		for ( let i = 0; i < n; i ++ ) { const an = rnd( TAU ), vv = v * rnd( 0.4, 1.2 ), dx = dir ? dir.x * vv + Math.cos( an ) * vv * 0.35 : Math.cos( an ) * vv, dz = dir ? dir.z * vv + Math.sin( an ) * vv * 0.35 : Math.sin( an ) * vv;
			parts.add( p.x + Math.cos( an ) * spread, p.y + rnd( spread * 0.6 ), p.z + Math.sin( an ) * spread, dx, up * rnd( 0.4, 1.4 ) + ( dir ? dir.y * vv * 0.6 : 0 ), dz, life * rnd( 0.7, 1.35 ), r, g, b, a * rnd( 0.6, 1.1 ), r, g, b, add, s0 * rnd( 0.7, 1.3 ), s1 * rnd( 0.7, 1.35 ), 0, rnd( - 0.6, 0.6 ), - 0.15, drag, turb, FAR_DOWN, Math.random() < 0.5 ? CELL.puffA : CELL.puffB, 0.10, lit, 0 ); }
	}
	function feathers( p, n, v = 2.5, spread = 0.6, dir = null, up = 2 ) {
		const fl = groundY( p.x, p.z ) + 0.03;
		for ( let i = 0; i < n; i ++ ) { const d = cone( dir, dir ? 0.9 : 2 ), s = rnd( 0.10, 0.24 ), vv = rnd( 0.3, 1 ) * v, m = spoil( 0.86, 0.88, 0.94, clamp01( sick() * 2.0 - rnd( 0.7 ) ) );
			parts.add( p.x + rnd( - 1, 1 ) * spread, p.y + rnd( - 0.5, 0.6 ) * spread, p.z + rnd( - 1, 1 ) * spread, d.x * vv, d.y * vv + rnd( up ), d.z * vv, rnd( 2.2, 5 ), m[ 0 ], m[ 1 ], m[ 2 ], 1, m[ 0 ], m[ 1 ], m[ 2 ], 0, s, s, - rnd( 1.4, 3.4 ), rnd( - 1.2, 1.2 ), 1.5, 2.1, 0.5, fl, CELL.feather, 0.02, 1, 0 ); }
	}
	function scales( p, n, v = 2, spread = 0.3, r = 1.5, g = 1.35, b = 1.05 ) {
		for ( let i = 0; i < n; i ++ ) { const d = cone( null, 2 ), s = rnd( 0.02, 0.055 ), vv = rnd( 0.2, 1 ) * v, k = rnd( 0.5, 1.5 );
			parts.add( p.x + rnd( - 1, 1 ) * spread, p.y + rnd( - 1, 1 ) * spread, p.z + rnd( - 1, 1 ) * spread, d.x * vv, d.y * vv + 0.4, d.z * vv, rnd( 0.8, 2.6 ), r * k, g * k, b * k, 0.9, r * 0.4, g * 0.4, b * 0.6, 0.6, s, s * 0.8, - rnd( 5, 11 ), rnd( - 3, 3 ), 0.5, 1.7, 0.4, FAR_DOWN, CELL.scale, 0.02, 0, 0 ); }
	}
	function drops( p, dir, n, v, r, g, b, size = 0.05 ) {
		const fl = groundY( p.x, p.z ) + 0.02;
		for ( let i = 0; i < n; i ++ ) { const d = cone( dir, 0.8 ), vv = rnd( 0.3, 1 ) * v, s = size * rnd( 0.5, 1.6 );
			parts.add( p.x, p.y, p.z, d.x * vv, d.y * vv + 1.2, d.z * vv, rnd( 0.4, 0.9 ), r, g, b, 1, r, g, b, 0, s, s * 0.6, 0.012, 0, 12, 0.7, 0, fl, CELL.drop, 0.0, 1, 0 ); }
	}
	function chips( p, dir, n, v, size = 0.05, r = 0.95, g = 0.92, b = 0.84 ) {
		const fl = groundY( p.x, p.z ) + 0.02;
		for ( let i = 0; i < n; i ++ ) { const d = cone( dir, 0.9 ), vv = rnd( 0.3, 1 ) * v, s = size * rnd( 0.4, 1.5 );
			parts.add( p.x, p.y, p.z, d.x * vv, d.y * vv + 1.4, d.z * vv, rnd( 0.7, 1.5 ), r, g, b, 1, r, g, b, 0, s, s, - rnd( 6, 16 ), rnd( - 9, 9 ), 13, 0.5, 0, fl, CELL.chip, 0.0, 1, 0 ); }
	}
	const sprite = ( p, cell, s0, s1, life, r, g, b, a = 1, spin = 0, fadeIn = 0.05, add = 1, delay = 0 ) => parts.add( p.x, p.y, p.z, 0, 0, 0, life, r, g, b, a, r, g, b, add, s0, s1, 0, spin, 0, 0, 0, FAR_DOWN, cell, fadeIn, 0, delay );
	function cut( p, dir, len, width, life, r, g, b ) {
		// a thin line of light where the blade went through
		const l = 0.02; parts.add( p.x, p.y, p.z, dir.x * l, dir.y * l, dir.z * l, life, r, g, b, 1, r * 0.3, g * 0.3, b * 0.5, 1, width, width * 0.15, len / l, 0, 0, 0, 0, FAR_DOWN, CELL.cut, 0.0, 0, 0 );
	}
	function shards( kind, p, dir, n, v, size, color, life = 5 ) {
		for ( let i = 0; i < n; i ++ ) { cone( dir, 0.9 ); debris.add( kind, _t.set( p.x + rnd( - .15, .15 ), p.y + rnd( - .15, .15 ), p.z + rnd( - .15, .15 ) ), _s.copy( _d ).multiplyScalar( rnd( 0.35, 1 ) * v ).setY( _d.y * v * 0.7 + rnd( 1, 4 ) ), size * rnd( 0.5, 1.5 ), color, life * rnd( 0.6, 1.2 ) ); }
	}

	// ------------------------------------------------------------ recipes
	const recipes = {
		sparks( p, d, k ) { streaks( p, d, count( 14, k ), d ? 0.65 : 2, 3, 11, 4.2, 2.6, 1.2 ); sprite( p, CELL.glow, 0.3, 0.7, 0.09, 1.6, 0.9, 0.35 ); },
		parry( p, d, k ) {
			sprite( p, CELL.star, 0.8, 3.2 * k, 0.15, 7, 7.4, 9, 1, 0.3 ); sprite( p, CELL.star, 0.3, 1.8 * k, 0.32, 1.6, 2.6, 5, 0.9, - 0.6 ); sprite( p, CELL.glow, 0.22, 0.5, 0.1, 9, 9.5, 11 );
			sprite( p, CELL.ring, 0.2, 3.2 * k, 0.30, 0.5, 0.9, 2.0, 0.9 ); sprite( p, CELL.glow, 0.9, 2.8 * k, 0.20, 0.16, 0.32, 0.85 );
			streaks( p, null, count( 46, k ), 2, 6, 17, 5.5, 4.6, 3.6, 0.024, 0.6, 0.04, 12, 1.9 ); streaks( p, d, count( 16, k ), 0.5, 5, 13, 3.0, 4.2, 7.5, 0.03, 0.4 );
			for ( let i = 0; i < 7; i ++ ) cut( p, cone( null, 2 ), rnd( 1.2, 3.0 ), 0.05, rnd( 0.10, 0.2 ), 5, 6, 8 );
			light( p, 0xa9c4ff, 2.2 * k, 0.3 ); api.shock( p, 0.75 * k ); api.punch( 0.42 * k, p ); api.flash( 0x7f9fff, 0.03 * k, 0.1 );
		},
		block( p, d, k ) { sprite( p, CELL.star, 0.3, 1.0 * k, 0.11, 4, 2.7, 1.3 ); sprite( p, CELL.ring, 0.1, 1.0 * k, 0.16, 0.7, 0.42, 0.18, 0.7 ); streaks( p, d, count( 20, k ), 1.0, 3, 10, 4.4, 2.8, 1.4 ); puffs( p, 2, { a: 0.18, s1: 0.8 } ); light( p, 0xffd9a8, 0.8 * k, 0.16 ); api.punch( 0.10 * k, p ); },
		hitBoss( p, d, k, c ) {
			const dir = d ? _v.copy( d ).normalize().clone() : UP;
			cut( p, dir, 1.5 + 1.2 * k, 0.12 + 0.06 * k, 0.14, 7, 7.4, 9 ); sprite( p, CELL.glow, 0.25, 0.4 + 0.25 * k, 0.09, 4, 4.4, 6 ); sprite( p, CELL.glow, 0.7, 1.3 + 0.6 * k, 0.14, 0.22, 0.3, 0.6 );
			const w = sick(), m = spoil( 0.92, 0.94, 1.02, Math.min( 1, w * 1.7 ), 0.10, 0.052, 0.022 ); drops( p, dir, count( 9 + 7 * w, k ), 4 + 3 * k, m[ 0 ], m[ 1 ], m[ 2 ], 0.045 + 0.022 * w ); spoil( 1.5, 1.35, 1.05, Math.min( 1, w * 1.1 ), 0.5, 0.32, 0.16 ); scales( p, count( 12, k ), 3.4, 0.25, m[ 0 ], m[ 1 ], m[ 2 ] );
			if ( w > 0.06 ) recipes.flecks( p, dir, k * ( 0.35 + 0.9 * w ) ); puffs( p, count( 2, k ), { r: 0.8, g: 0.78, b: 0.86, a: 0.26, s1: 0.9 + 0.5 * k, dir, v: 1.6 } );
			streaks( p, dir, count( 7, k ), 0.7, 3, 9, 3.6, 3.8, 4.8, 0.018, 0.3 );
			if ( k > 1.25 ) { feathers( p, count( 3, k ), 3, 0.3, dir ); shards( 'plate', p, dir, count( 1.6, k ), 4, 0.07, 0xf3efe6, 4 ); for ( let i = 0; i < 3; i ++ ) cut( p, cone( dir, 0.7 ), rnd( 1, 2.4 ), 0.05, 0.12, 5, 5, 7 ); }
			light( p, 0xdfe6ff, 0.7 * k, 0.14 ); if ( k > 1.1 ) api.punch( 0.10 * k, p );
		},
		hitPlayer( p, d, k ) {
			const dir = d ? _v.copy( d ).normalize().clone() : UP;
			cut( p, dir, 1.9, 0.14, 0.16, 8, 1.6, 2.0 ); sprite( p, CELL.star, 0.3, 1.6 * k, 0.12, 5, 1.4, 1.6 ); sprite( p, CELL.glow, 0.5, 1.6 * k, 0.16, 0.8, 0.08, 0.10 );
			chips( p, dir, count( 9, k ), 6, 0.055 ); drops( p, dir, count( 8, k ), 5, 0.62, 0.06, 0.10, 0.035 ); streaks( p, dir, count( 14, k ), 0.9, 3, 10, 4.6, 1.8, 1.0 ); puffs( p, 3, { a: 0.24, s1: 0.9 } );
			light( p, 0xff4a50, 0.7 * k, 0.2 ); api.punch( 0.26 * k, p ); api.hurt( 0.55 * k );
		},
		porcelain( p, d, k ) { for ( let i = 0; i < 3; i ++ ) { shards( 'plate', p, d, count( 3, k ), 6, 0.13, enamel(), 7 ); shards( 'shard', p, d, count( 2.6, k ), 7, 0.045, enamel(), 5 ); } const w = sick(); if ( w > 0.1 ) chips( p, d, count( 14 * w, k ), 6, 0.06, 0.20, 0.115, 0.05 ); chips( p, d, count( 18 - 9 * w, k ), 7, 0.06 ); puffs( p, count( 5, k ), { r: 0.86, g: 0.84, b: 0.86, a: 0.4, s1: 1.4, v: 1.4 } ); sprite( p, CELL.glow, 0.5, 1.4 * k, 0.12, 0.8, 0.85, 1.2 ); },
		toothChips( p, d, k ) { shards( 'shard', p, d, count( 6, k ), 5, 0.045, 0xf3ecd9, 5 ); chips( p, d, count( 12, k ), 5, 0.05 ); puffs( p, count( 2, k ), { r: 0.85, g: 0.82, b: 0.76, a: 0.3, s1: 0.7 } ); },
		// ---- rot. Ochre, brown and black, lit by the room and by nothing else
		flecks( p, d, k ) { drops( p, d || UP, count( 9, k ), 4.5, 0.055, 0.028, 0.012, 0.055 ); chips( p, d || UP, count( 7, k ), 4.5, 0.042, 0.17, 0.09, 0.035 ); puffs( p, count( 1.6, k ), { r: 0.22, g: 0.145, b: 0.075, a: 0.34, s0: 0.12, s1: 0.8, life: 0.8, v: 1.1, dir: d } ); if ( Math.random() < 0.35 + 0.5 * k ) api.stain( _s.set( p.x + ( d ? d.x : 0 ) * rnd( 0.6, 1.8 ) + rnd( - .4, .4 ), 0, p.z + ( d ? d.z : 0 ) * rnd( 0.6, 1.8 ) + rnd( - .4, .4 ) ), { size: rnd( 0.4, 0.8 ) * ( 0.7 + 0.6 * k ) } ); },
		rotchips( p, d, k ) { shards( 'shard', p, d, count( 3, k ), 4.5, 0.05, 0x8a5c22, 5 ); shards( 'shard', p, d, count( 4, k ), 4.5, 0.045, 0x2c1a0c, 5 ); chips( p, d, count( 9, k ), 4.6, 0.055, 0.42, 0.27, 0.10 ); chips( p, d, count( 9, k ), 4.6, 0.05, 0.09, 0.05, 0.025 ); puffs( p, count( 4, k ), { r: 0.30, g: 0.20, b: 0.10, a: 0.42, s0: 0.15, s1: 1.0, life: 1.2, v: 0.8 } ); },
		drip( p, d, k ) { drops( p, UP, count( 2, k ), 1.6, 0.075, 0.038, 0.014, 0.055 ); },
		wake( p, d, k ) { puffs( p, 2, { r: 0.22, g: 0.13, b: 0.05, a: 0.95, s0: 0.30, s1: 0.85, life: 0.75, v: 0.25, up: 0.15, spread: 0.05, drag: 2, turb: 0.2 } ); if ( Math.random() < 0.5 ) chips( p, null, 1, 1.4, 0.05, 0.22, 0.13, 0.05 ); },
		cough( p, d, k ) {
			// the moment a tooth goes bad: one brown breath that everybody sees, and bits of what was white
			puffs( p, count( 12, k ), { r: 0.36, g: 0.225, b: 0.10, a: 0.8, s0: 0.22, s1: 1.3, life: 1.1, v: 1.5, up: 0.5, spread: 0.16, drag: 3.2, turb: 0.2 } ); puffs( p, count( 6, k ), { r: 0.13, g: 0.08, b: 0.035, a: 0.75, s0: 0.14, s1: 0.75, life: 1.4, v: 0.3, up: 1.7, spread: 0.1, drag: 1.5, turb: 0.3 } );
			chips( p, UP, count( 12, k ), 3.4, 0.05, 0.13, 0.07, 0.03 ); chips( p, UP, count( 6, k ), 3.2, 0.05, 0.62, 0.50, 0.30 ); recipes.flecks( p, UP, 0.4 * k );
		},
		// a rotten tooth bursts on her: wet, brown, and it hangs in the air for a second
		splat( p, d, k ) {
			const q = ( d ? _s.copy( d ).normalize() : _s.set( 0, 1, 0 ) ).clone(), back = q.clone().multiplyScalar( - 0.7 ).setY( 0.6 );
			puffs( p, count( 14, k ), { r: 0.30, g: 0.185, b: 0.08, a: 0.9, s0: 0.35, s1: 2.0, life: 1.25, v: 3.2, up: 0.5, spread: 0.25, drag: 4.2, turb: 0.2 } ); puffs( p, count( 9, k ), { r: 0.10, g: 0.06, b: 0.028, a: 0.9, s0: 0.3, s1: 1.4, life: 1.6, v: 1.1, up: 0.9, spread: 0.3, drag: 2.4, turb: 0.3 } );
			drops( p, back, count( 34, k ), 7, 0.10, 0.052, 0.018, 0.095 ); drops( p, UP, count( 14, k ), 5, 0.24, 0.13, 0.045, 0.07 ); chips( p, back, count( 16, k ), 7, 0.075, 0.50, 0.33, 0.13 ); chips( p, null, count( 10, k ), 5, 0.06, 0.09, 0.05, 0.025 ); recipes.flecks( p, back, 0.7 * k );
			sprite( p, CELL.star, 0.4, 2.2 * k, 0.16, 4.2, 3.6, 2.6 ); api.shock( p, 0.55 * k ); api.punch( 0.3 * k, p );
			api.stain( _v.set( p.x + back.x, 0, p.z + back.z ), { size: 1.5 * k, power: 1.2, delay: 0.3 } );
		},
		rotdust( p, d, k ) { puffs( p, count( 5, k ), { r: 0.32, g: 0.215, b: 0.11, a: 0.34, s0: 0.10, s1: 0.75 + 0.35 * k, life: 1.4, v: 0.45, up: 0.35, spread: 0.14, dir: d, drag: 1.8, turb: 0.2 } ); chips( p, d || UP, count( 4, k ), 1.6, 0.03, 0.12, 0.065, 0.03 ); },
		crumble( p, d, k ) {
			// a big tooth gives up: it sinks in on itself, brown dust rolls out along the linen
			const y = groundY( p.x, p.z ); recipes.rotchips( p, UP, 1.5 * k ); shards( 'plate', p, UP, count( 5, k ), 3.4, 0.16, 0x6b4319, 8 ); shards( 'plate', p, UP, count( 4, k ), 3, 0.13, 0x241509, 8 );
			for ( let i = 0, n = count( 16, k ); i < n; i ++ ) { const a = rnd( TAU ), v = rnd( 1.0, 2.8 ), c = rnd( 0.7, 1.2 ); parts.add( p.x + Math.cos( a ) * 0.4, y + rnd( 0.1, 0.5 ), p.z + Math.sin( a ) * 0.4, Math.cos( a ) * v, rnd( 0.1, 0.8 ), Math.sin( a ) * v, rnd( 1.4, 2.8 ), 0.30 * c, 0.20 * c, 0.10 * c, 0.5, 0.26, 0.18, 0.10, 0, 0.35, rnd( 1.3, 2.4 ), 0, rnd( - .4, .4 ), - 0.05, 1.7, 0.15, FAR_DOWN, i & 1 ? CELL.puffA : CELL.puffB, 0.08, 1, 0 ); }
			api.stain( p, { size: 2.2 * k, time: 60 } );
		},
		goo( p, d, k ) {
			// thick and dark, it does not come all at once
			const q = d || UP, fl = groundY( p.x, p.z ) + 0.03, sx = rnd( - 0.25, 0.25 );
			for ( let i = 0, n = count( 80, k ); i < n; i ++ ) {
				const w = Math.random() * 0.34, c = cone( q, 0.30 ), v = rnd( 2.6, 5.6 ) * ( 0.75 + 0.25 * k ), s = rnd( 0.045, 0.125 ), m = Math.random(), g = m < 0.55 ? 0.028 : m < 0.85 ? 0.085 : 0.24;
				parts.add( p.x, p.y, p.z, c.x * v + sx * q.z, c.y * v + 0.8, c.z * v - sx * q.x, rnd( 0.7, 1.35 ), g, g * 0.53, g * 0.2, 1, g, g * 0.53, g * 0.2, 0, s, s * 0.75, 0.016, 0, 11, 0.5, 0, fl, CELL.drop, 0, 1, w );
			}
			puffs( p, count( 5, k ), { r: 0.20, g: 0.13, b: 0.06, a: 0.5, s0: 0.15, s1: 1.0, life: 0.9, dir: q, v: 1.9 } ); chips( p, q, count( 5, k ), 4, 0.05, 0.42, 0.27, 0.10 );
			api.stain( _s.set( p.x + q.x * 1.9, 0, p.z + q.z * 1.9 ), { size: 1.0 + 0.7 * k, time: 34, power: 1.35, delay: 0.45 } );
		},

		dust( p, d, k ) { puffs( p, count( 6, k ), { r: 0.72, g: 0.78, b: 0.95, a: 0.36, s0: 0.15, s1: 0.8 + 0.3 * k, life: 0.8, v: 1.0, up: 0.3, spread: 0.15, dir: d } ); },
		land( p, d, k ) {
			const y = groundY( p.x, p.z ), q = _v.set( p.x, y + 0.1, p.z ).clone(), n = count( 18, k );
			for ( let i = 0; i < n; i ++ ) { const a = i / n * TAU + rnd( 0.3 ), v = rnd( 2.2, 4.6 ) * ( 0.6 + 0.5 * k ); parts.add( q.x + Math.cos( a ) * 0.3, q.y + rnd( 0.1 ), q.z + Math.sin( a ) * 0.3, Math.cos( a ) * v, rnd( 0.2, 0.9 ), Math.sin( a ) * v, rnd( 0.8, 1.6 ), 0.75, 0.8, 0.96, 0.5, 0.72, 0.78, 0.95, 0, 0.3, rnd( 1.0, 1.9 ) * ( 0.6 + 0.5 * k ), 0, rnd( - .5, .5 ), - 0.1, 2.6, 0.1, FAR_DOWN, i & 1 ? CELL.puffA : CELL.puffB, 0.08, 1, 0 ); }
			if ( k > 0.8 ) { feathers( q, count( 7, k ), 3.2, 0.8, null, 3.2 ); ground.add( MARK.ring, q.x, y, q.z, 1.6 + 2.2 * k, 0.45, 0.55, 0.65, 0.95, 0.5 ); }
		},
		slam( p, d, k ) { recipes.land( p, d, k * 1.3 ); const y = groundY( p.x, p.z ); ground.add( MARK.crack, p.x, y, p.z, 1.5 + 1.1 * k, 7, 0.9, 1.1, 1.8, 1.6 ); streaks( { x: p.x, y: y + 0.15, z: p.z }, UP, count( 12, k ), 0.9, 4, 10, 2.6, 2.8, 3.6 ); light( { x: p.x, y: y + 1, z: p.z }, 0xcfdcff, 0.9 * k, 0.2 ); api.punch( 0.22 * k, p ); api.shock( p, 0.4 * k ); },
		feathers( p, d, k ) { feathers( p, count( 12, k ), 2.6, 0.7, d ); },
		mothdust( p, d, k ) { const w = sick(), m = spoil( 1.5, 1.35, 1.05, Math.min( 1, w * 1.1 ), 0.5, 0.32, 0.16 ); scales( p, count( 26, k ), 2.6, 0.5, m[ 0 ], m[ 1 ], m[ 2 ] ); spoil( 0.72, 0.66, 0.6, w, 0.34, 0.24, 0.14 ); puffs( p, count( 4, k ), { r: m[ 0 ], g: m[ 1 ], b: m[ 2 ], a: 0.24, s1: 1.5, life: 1.3, turb: 0.3 } ); },
		coin( p, d, k ) { sprite( p, CELL.star, 0.15, 0.95 * k, 0.32, 3.8, 3.9, 4.6, 1, 1 ); sprite( p, CELL.ring, 0.08, 0.9 * k, 0.3, 0.9, 1.0, 1.4, 0.8 ); streaks( p, UP, count( 10, k ), 0.9, 1.5, 4.5, 2.8, 3.0, 4.0, 0.015, 0.5, 0.03, 8 ); },
		coinArt( p, d, k ) {
			const dir = d ? _v.copy( d ).normalize().clone() : UP; cut( p, dir, 6, 0.4, 0.26, 10, 9.4, 7.6 ); for ( let i = 0; i < 10; i ++ ) cut( p, cone( dir, 0.9 ), rnd( 2, 5 ), 0.08, rnd( 0.14, 0.3 ), 7, 6.6, 5 );
			sprite( p, CELL.star, 0.8, 4.6 * k, 0.24, 7, 5.6, 3.2 ); sprite( p, CELL.glow, 0.3, 0.9, 0.14, 9, 8, 6 ); sprite( p, CELL.glow, 1.2, 3.6 * k, 0.26, 0.7, 0.42, 0.14 ); sprite( p, CELL.ring, 0.3, 5 * k, 0.4, 1.3, 0.85, 0.36 ); shards( 'coin', p, null, 12, 7, 0.09, 0xdfe4ee, 6 ); streaks( p, null, 50, 2, 6, 18, 5.5, 5, 3.6, 0.026, 0.7 ); feathers( p, 12, 4, 0.6 ); drops( p, dir, 20, 9, 0.94, 0.95, 1.0, 0.06 );
			light( p, 0xffd08a, 2.6 * k, 0.42 ); api.shock( p, 1 ); api.punch( 0.6, p ); api.flash( 0xffc070, 0.045, 0.14 );
		},
		heal( p, d, k ) {
			sprite( p, CELL.glow, 0.4, 1.7 * k, 0.5, 0.55, 0.38, 0.16, 0.9, 0, 0.15 ); sprite( p, CELL.star, 0.2, 1.1, 0.35, 3.4, 3, 2.2 ); sprite( p, CELL.ring, 1.6, 0.2, 0.35, 0.7, 0.5, 0.24, 0.8 );
			for ( let i = 0, n = count( 16, k ); i < n; i ++ ) { const a = rnd( TAU ), r = rnd( 0.2, 0.6 ); parts.add( p.x + Math.cos( a ) * r, p.y - rnd( 0.9 ), p.z + Math.sin( a ) * r, 0, rnd( 0.8, 2 ), 0, rnd( 0.6, 1.3 ), 2.6, 2.3, 1.6, 1, 1.4, 1.0, 0.6, 1, 0.045, 0.01, 0, 0, 0, 0.6, 0.12, FAR_DOWN, CELL.glow, 0.1, 0, 0 ); }
			light( p, 0xffd49a, 0.6 * k, 0.4 );
		},
		eat( p, d, k ) {
			sprite( p, CELL.star, 0.3, 1.8 * k, 0.4, 4.6, 2.8, 3.4 ); sprite( p, CELL.ring, 2.4, 0.2, 0.45, 0.9, 0.24, 0.42, 0.9 ); sprite( p, CELL.glow, 0.6, 2.0 * k, 0.5, 0.6, 0.12, 0.24, 0.9, 0, 0.15 );
			for ( let i = 0, n = count( 22, k ); i < n; i ++ ) { const c = cone( null, 2 ), r = rnd( 0.8, 1.9 ), t = rnd( 0.3, 0.6 ); parts.add( p.x + c.x * r, p.y + c.y * r, p.z + c.z * r, - c.x * r / t, - c.y * r / t, - c.z * r / t, t, 3.4, 2.2, 2.6, 1, 4, 1.6, 2.2, 1, 0.03, 0.02, 0.03, 0, 0, 0, 0, FAR_DOWN, CELL.spark, 0.3, 0, 0 ); }
			scales( p, 16, 2.2, 0.4 ); light( p, 0xff8aa6, 0.9 * k, 0.5 );
		},
		charge( p, d, k, c ) {
			const [ r, g, b ] = c ? tint( c, 3.2 ) : [ 2.6, 3.0, 4.2 ];
			for ( let i = 0, n = count( 6, k ); i < n; i ++ ) { const q = cone( null, 2 ), l = rnd( 0.7, 1.5 ), t = rnd( 0.22, 0.42 ); parts.add( p.x + q.x * l, p.y + q.y * l, p.z + q.z * l, - q.x * l / t, - q.y * l / t, - q.z * l / t, t, r, g, b, 1, r, g, b, 1, 0.022, 0.012, 0.03, 0, 0, 0, 0, FAR_DOWN, CELL.spark, 0.35, 0, 0 ); }
		},
		charged( p, d, k, c ) { const [ r, g, b ] = c ? tint( c, 5 ) : [ 4.4, 4.8, 6.2 ]; sprite( p, CELL.star, 0.3, 2 * k, 0.28, r, g, b ); sprite( p, CELL.ring, 0.2, 1.8 * k, 0.28, r * 0.3, g * 0.3, b * 0.3 ); streaks( p, null, count( 16, k ), 2, 3, 8, r, g, b, 0.018, 0.4 ); light( p, 0xdfe8ff, 1.1, 0.25 ); },
		perfect( p, d, k ) { sprite( p, CELL.ring, 0.4, 3.0 * k, 0.4, 0.8, 1.1, 1.8, 0.9 ); feathers( p, count( 8, k ), 2.6, 0.4, null, 2.4 ); scales( p, 14, 3, 0.4, 1.2, 1.6, 2.6 ); api.shock( p, 0.35 ); },
		milk( p, d, k ) { drops( p, d || UP, count( 22, k ), 6.5, 1.0, 0.98, 0.94, 0.075 ); puffs( p, count( 3, k ), { r: 0.92, g: 0.9, b: 0.9, a: 0.35, s1: 0.8 } ); },
		gum( p, d, k ) { drops( p, d || UP, count( 20, k ), 6, 0.55, 0.05, 0.10, 0.06 ); puffs( p, count( 3, k ), { r: 0.6, g: 0.14, b: 0.2, a: 0.3, s1: 0.9 } ); },
		linen( p, d, k ) { for ( let i = 0, n = count( 12, k ); i < n; i ++ ) { const q = cone( d || UP, 0.9 ), v = rnd( 1, 4 ); parts.add( p.x, p.y, p.z, q.x * v, q.y * v + 1, q.z * v, rnd( 1, 2.4 ), 0.8, 0.84, 0.95, 1, 0.8, 0.84, 0.95, 0, rnd( 0.08, 0.2 ), 0.14, - rnd( 2, 5 ), rnd( - 3, 3 ), 2, 2, 0.3, groundY( p.x, p.z ), CELL.fiber, 0, 1, 0 ); } puffs( p, count( 3, k ), { a: 0.3 } ); },
		death( p, d, k ) { feathers( p, count( 26, k ), 2.4, 0.7, null, 2.8 ); puffs( p, 8, { a: 0.35, s1: 1.6, life: 1.6, up: 0.6 } ); chips( p, UP, 16, 4.5, 0.05 ); }
	};
	recipes.blood = recipes.hitPlayer; recipes.hit = recipes.hitBoss; recipes.impact = recipes.slam; recipes.dodge = recipes.dust; recipes.teeth = recipes.toothChips; recipes.enamel = recipes.toothChips; recipes.gold = recipes.coin; recipes.art = recipes.coinArt; recipes.riposte = recipes.coinArt; recipes.steal = recipes.eat;

	// ------------------------------------------------------------ the picture itself
	const G = post.grade, now = {}, from = {}, to = {}; let moodT = 1, moodDur = 0.001;
	const KEYS = [ 'exposure', 'contrast', 'sat', 'bloom', 'vignette', 'grain', 'shaft', 'mist', 'chroma' ], VKEYS = [ 'shadow', 'light', 'vig' ];
	const copyMood = ( d, s ) => { for ( const k of KEYS ) d[ k ] = s[ k ]; for ( const k of VKEYS ) d[ k ] = ( d[ k ] || new THREE.Vector3() ).copy( s[ k ] ); return d; };
	copyMood( now, MOODS.menu ); copyMood( from, now ); copyMood( to, now );

	let punch = 0, hurt = 0, low = 0, beat = 0, flashA = 0, flashT = 1, flashLife = 1, shockN = 0;
	const flashCol = new THREE.Color(), center = new THREE.Vector2( 0.5, 0.5 ), shockList = [ 0, 1, 2 ].map( () => ( { pos: new THREE.Vector3(), t: 1, life: 0.001, k: 0 } ) );
	const focus = { on: 0, want: 0, target: null, dist: 8 };
	const carry = {}, glints = [];

	function onScreen( p, out ) { _s.copy( p ).project( camera ); if ( _s.z > 1 ) return false; out.set( _s.x * 0.5 + 0.5, _s.y * 0.5 + 0.5 ); return true; }
	const asPos = p => ! p ? null : p.isObject3D ? p.getWorldPosition( _v ).clone() : p.isVector3 ? p : new THREE.Vector3( p.x || 0, p.y || 0, p.z || 0 );

	const api = {
		renderer, post, stats: post.stats, scene: fxScene, parts, ground, trails, debris, flies, MOODS, CELL, MARK,

		burst( kind, pos, o = {} ) {
			const p = asPos( pos ); if ( ! p || p.x !== p.x ) return;
			const d = o.dir ? _t.set( o.dir.x || 0, o.dir.y || 0, o.dir.z || 0 ) : null; const dir = d && d.lengthSq() > 1e-6 ? d.clone().normalize() : null;
			( recipes[ kind ] || recipes.sparks )( p.clone ? p.clone() : p, dir, o.power === undefined ? 1 : o.power, o.color );
		},
		emit( kind, pos, rate, dt, o = {} ) {
			// kinds that make several particles per call count as that many
			const per = { feathers: 12, mothdust: 26, dust: 5, heal: 16, charge: 6, milk: 22, eat: 22, sparks: 14 }[ kind ] || 1;
			const n = ( carry[ kind ] || 0 ) + rate * dt; const whole = Math.floor( n ); carry[ kind ] = n - whole;
			const p = asPos( pos ); if ( ! p ) return;
			const d = o.dir;
			for ( let i = 0; i < Math.min( whole, 12 ); i ++ ) {
				if ( kind === 'feathers' ) feathers( p, 1, 1.4, o.spread || 0.6, d, 0.6 );
				else if ( kind === 'mothdust' ) { const m = spoil( 1.5, 1.35, 1.05, Math.min( 1, sick() * 1.1 ), 0.5, 0.32, 0.16 ); scales( p, 1, 0.8, o.spread || 0.5, m[ 0 ], m[ 1 ], m[ 2 ] ); }
				else if ( kind === 'dust' ) puffs( p, 1, { a: 0.2, s0: 0.15, s1: 0.8, life: 0.9, v: 0.6, up: 0.2, spread: o.spread || 0.2, dir: d } );
				else if ( kind === 'milk' ) drops( p, d || UP, 1, 3, 1, 0.98, 0.94, 0.05 );
				else if ( kind === 'sparks' ) streaks( p, d, 1, 0.6, 2, 7, 4.2, 2.6, 1.2 );
				else if ( kind === 'heal' || kind === 'motes' ) { const [ r, g, b ] = o.color ? tint( o.color, 3 ) : [ 2.6, 2.3, 1.6 ]; const s = o.spread || 0.3; parts.add( p.x + rnd( - s, s ), p.y + rnd( - s, s ), p.z + rnd( - s, s ), 0, rnd( 0.3, 1 ), 0, rnd( 0.6, 1.4 ), r, g, b, 1, r * 0.4, g * 0.3, b * 0.3, 1, 0.035, 0.008, 0, 0, 0, 0.4, 0.2, FAR_DOWN, CELL.glow, 0.15, 0, 0 ); }
				else if ( kind === 'burn' ) parts.add( p.x + rnd( - 0.02, 0.02 ), p.y, p.z + rnd( - 0.02, 0.02 ), rnd( - 0.25, 0.25 ), rnd( 0.5, 1.3 ), rnd( - 0.25, 0.25 ), rnd( 0.18, 0.42 ), 5.2, 3.9, 1.7, 1, 1.5, 0.5, 0.08, 1, 0.085, 0.012, 0, 0, 0, 1.2, 0.35, FAR_DOWN, CELL.glow, 0.1, 0, 0 );
				else if ( kind === 'coin' ) { streaks( p, null, 2, 2, 0.3, 1.4, 2.4, 2.8, 4.0, 0.012, 0.32, 0.03, 4 ); sprite( p, CELL.glow, 0.12, 0.02, 0.2, 0.7, 0.9, 1.5 ); }
				else if ( kind === 'smoke' ) puffs( p, 1, { r: 0.25, g: 0.22, b: 0.3, a: 0.35, s0: 0.3, s1: 1.6, life: 1.6, v: 0.3, up: 0.7, spread: o.spread || 0.3 } );
				else ( recipes[ kind ] || recipes.sparks )( p, d, ( o.power || 1 ) / per, o.color );
			}
		},

		ribbon( o ) { return trails.create( o ); },   // for keeps: her blade, her claws, her wings
		// his sword: one cut at a time. Bad teeth in his mouth are in his blade too
		trail( o ) { const row = game.teeth && game.teeth.row, worn = row ? row.filter( k => k === 'rot' ).length : 0, last = game.combat && game.combat.last; return trails.take( { ...o, ...( last ? { color: 0xffefc4, color2: 0xff9a2e } : null ), life: ( o.life || 0.18 ) * ( last ? 1.9 : 1.35 ), power: ( o.power || 1 ) * ( last ? 2.1 : 1.55 ), dark: 0.16, rot: Math.min( 1, worn * 0.4 ) } ); },
		light,

		// the star of danger on a weapon. white = you can parry this, red = you can not
		glint( pos, o = {} ) {
			if ( typeof o !== 'object' || o === null || o.isColor ) o = { color: o };
			const p = asPos( pos ); if ( ! p ) return; const k = o.size || 1, [ r, g, b ] = tint( o.color === undefined ? 0xeaf2ff : o.color, 7 ), obj = pos.isObject3D ? pos : null, live = o.follow || ( game.player && game.player.weapon && pos === game.player.weapon.tip ) ? pos : null;   // his own blade: the star stays on it
			glints.push( { obj, live, p: p.clone(), t: 0, life: o.time || ( live ? 0.26 : 0.36 ), k, r, g, b } ); light( p, o.color === undefined ? 0xeaf2ff : o.color, 1.3 * k, 0.35 );
			streaks( p, null, 7, 2, 2, 5, r * 0.7, g * 0.7, b * 0.7, 0.014, 0.35, 0.03, 3 );
		},

		ring( pos, o = {}, color, time ) {
			if ( typeof o === 'number' ) o = { radius: o, color, time };
			const p = asPos( pos ); if ( ! p ) return null; const [ r, g, b ] = tint( o.color === undefined ? 0xa9bcff : o.color, o.power || 2.4 );
			return ground.add( MARK.ring, p.x, o.y !== undefined ? o.y : groundY( p.x, p.z ), p.z, o.radius || 5, o.time || 0.6, r, g, b, 1, { linear: !! o.linear, height: o.height || 0.9, delay: o.delay || 0 } );
		},
		telegraph( pos, radius = 1, seconds = 1, color = 0xff5a66 ) { const p = asPos( pos ); if ( ! p ) return null; const [ r, g, b ] = tint( color, 2.2 ); return ground.add( MARK.warn, p.x, groundY( p.x, p.z ), p.z, radius, seconds, r, g, b, 1 ); },
		crack( pos, o = {} ) { const p = asPos( pos ); if ( ! p ) return null; const [ r, g, b ] = tint( o.color === undefined ? 0xa9bcff : o.color, 1.8 ); return ground.add( MARK.crack, p.x, groundY( p.x, p.z ), p.z, o.size || 2, o.time || 7, r, g, b, 1 ); },
		// rot soaks into the linen. A look, never a danger: ragged and matt
		stain( pos, o = {} ) { const p = asPos( pos ); if ( ! p ) return null; return ground.add( MARK.stain, p.x, groundY( p.x, p.z ), p.z, ( o.size || 1 ) * 1.3, o.time || rnd( 18, 28 ), 0.030, 0.0145, 0.0055, o.power || 1, { height: 0.5, delay: o.delay || 0 } ); },
		slash( pos, dir, o = {} ) { const p = asPos( pos ); if ( ! p ) return; const [ r, g, b ] = tint( o.color === undefined ? 0xeaf2ff : o.color, o.power || 7 ); cut( p, _t.copy( dir ).normalize(), o.length || 2.5, o.width || 0.12, o.time || 0.16, r, g, b ); },
		sprite( pos, cell, o = {} ) { const p = asPos( pos ); if ( ! p ) return; const [ r, g, b ] = tint( o.color === undefined ? 0xffffff : o.color, o.power || 2 ); sprite( p, CELL[ cell ] || 0, o.from || 0.2, o.to || 1, o.time || 0.4, r, g, b, o.alpha === undefined ? 1 : o.alpha, o.spin || 0, o.fadeIn || 0.05, o.add === undefined ? 1 : o.add ); },

		// ---- screen
		punch( k, pos ) { punch = Math.min( 1, Math.max( punch, k ) ); const p = asPos( pos ); if ( ! p || ! onScreen( p, center ) ) center.set( 0.5, 0.5 ); center.x = Math.min( 0.9, Math.max( 0.1, center.x ) ); center.y = Math.min( 0.9, Math.max( 0.1, center.y ) ); },
		flash( color, amount = 0.3, time = 0.2 ) { flashCol.set( color ); flashA = amount; flashT = 0; flashLife = Math.max( 0.02, time ); },
		hurt( k ) { hurt = Math.min( 1, Math.max( hurt, k ) ); },
		shock( pos, k = 0.6, time = 0.55 ) { const p = asPos( pos ); if ( ! p ) return; const s = shockList[ shockN ++ % 3 ]; s.pos.copy( p ); s.t = 0; s.life = time; s.k = Math.min( 1.4, k ); },
		mood( name, seconds = 1 ) { const m = MOODS[ name ]; if ( ! m ) return; copyMood( from, now ); copyMood( to, m ); moodT = 0; moodDur = Math.max( 0.001, seconds ); if ( seconds <= 0 ) { copyMood( now, m ); moodT = 1; } },
		focus( target, range = 9, blur = 9 ) { if ( target === null || target === undefined ) { focus.want = 0; return; } focus.want = 1; focus.target = target; post.focus.range = range; post.focus.coc = blur; },

		setQuality( name, fixed ) { post.setQuality( name, fixed ); game.quality = post.tier; },
		get quality() { return post.tier; },
		resize( w, h ) { const cap = post.tier === 'high' ? 1.5 : 1; post.resize( w, h, Math.min( window.devicePixelRatio || 1, cap ) ); },

		update( dt, rdt = dt ) {
			shared.uTime.value += dt; shared.uRealTime.value += rdt; post.uniforms.time.value = shared.uRealTime.value % 3600;
			for ( const o of lamps ) {
				if ( o.t < o.life ) { o.t += Math.max( dt, rdt * 0.25 ); if ( o.follow ) o.follow.getWorldPosition( o.l.position ); }
				const k = clamp01( 1 - o.t / o.life ); o.l.intensity = o.I * k * k;
			}
			for ( let i = glints.length - 1; i >= 0; i -- ) {
				const g = glints[ i ]; g.t += Math.max( dt, rdt * 0.3 ); if ( g.obj ) g.obj.getWorldPosition( g.p ); else if ( g.live ) g.p.copy( g.live ); const u = g.t / g.life; if ( u >= 1 ) { glints.splice( i, 1 ); continue; }
				const s = Math.min( g.k * 2.4, 0.26 * g.p.distanceTo( camera.position ) ) * ( u < 0.3 ? u / 0.3 : 1 - ( u - 0.3 ) / 0.7 ), l = 0.034; if ( s < 0.02 ) continue;   // a star in the hand, not a sun in the lens
				parts.add( g.p.x, g.p.y, g.p.z, 0, 0, 0, l, g.r, g.g, g.b, 1.4, g.r, g.g, g.b, 1, s, s, 0, 0, 0, 0, 0, FAR_DOWN, CELL.star, 0, 0, 0 );
				parts.add( g.p.x, g.p.y, g.p.z, 0.02, 0, 0, l, g.r * 0.35, g.g * 0.35, g.b * 0.35, 1, g.r * 0.3, g.g * 0.3, g.b * 0.3, 1, s * 0.05, s * 0.05, s * 90, 0, 0, 0, 0, FAR_DOWN, CELL.spark, 0, 0, 0 );
			}
			debris.update( dt, groundY, camera.position ); ground.update(); wired.update( dt ); trails.update();

			// mood
			if ( moodT < 1 ) { moodT = Math.min( 1, moodT + rdt / moodDur ); const e = moodT * moodT * ( 3 - 2 * moodT ); for ( const k of KEYS ) now[ k ] = from[ k ] + ( to[ k ] - from[ k ] ) * e; for ( const k of VKEYS ) now[ k ].lerpVectors( from[ k ], to[ k ], e ); }
			const hp = game.player && game.player.alive !== false && ( game.state === 'fight' ) ? game.player.hp : 100;
			low += ( ( hp <= 30 ? 0.30 + ( 30 - hp ) / 30 * 0.3 : 0 ) - low ) * Math.min( 1, rdt * 3 ); beat += rdt * ( 1.1 + low * 1.2 );
			const sour = game.rot ? game.rot.level || 0 : 0;   // the night itself goes off, a little
			const bt = beat % 1, thump = Math.exp( - bt * 9 ) + 0.6 * Math.exp( - Math.abs( bt - 0.22 ) * 14 );
			punch = Math.max( 0, punch - rdt * ( 0.6 + punch * 6 ) ); hurt = Math.max( 0, hurt - rdt * ( 0.35 + hurt * 1.4 ) );
			if ( flashT < flashLife ) flashT += rdt; const fl = flashA * clamp01( 1 - flashT / flashLife );
			G.uExposure.value = now.exposure; G.uContrast.value = now.contrast; G.uSat.value = now.sat * ( 1 - low * 0.35 ); G.uBloom.value = now.bloom; G.uVignette.value = now.vignette; G.uGrain.value = now.grain; G.uChroma.value = now.chroma + punch * 2.4 + hurt * 0.9;
			G.uShadowTint.value.copy( now.shadow ); G.uLightTint.value.copy( now.light ); if ( sour > 0 ) { G.uSat.value *= 1 - 0.10 * sour; G.uShadowTint.value.multiply( _v.set( 1 + 0.10 * sour, 1 + 0.04 * sour, 1 - 0.20 * sour ) ); G.uLightTint.value.multiply( _v.set( 1 + 0.04 * sour, 1 + 0.015 * sour, 1 - 0.17 * sour ) ); }
			const wash = game.rot ? game.rot.wash || 0 : 0; post.wash.z = 70 - 125 * wash; post.wash.w = wash > 0 && wash < 1 ? Math.min( 1, wash * 9 ) * Math.min( 1, ( 1 - wash ) * 5 ) : 0; G.uVigCol.value.copy( now.vig ); G.uRadial.value = punch; G.uCenter.value.copy( center );
			G.uHurt.value = hurt; G.uLow.value = low * ( 0.7 + 0.5 * thump ); G.uFlash.value.set( flashCol.r * fl, flashCol.g * fl, flashCol.b * fl );

			// refraction rings
			for ( let i = 0; i < 3; i ++ ) { const s = shockList[ i ], v = post.shocks[ i ]; if ( s.t < s.life ) { s.t += Math.max( dt, rdt * 0.35 ); const u = clamp01( s.t / s.life ); if ( onScreen( s.pos, _shock ) ) v.set( _shock.x, _shock.y, 0.02 + 0.95 * ( 1 - Math.pow( 1 - u, 2 ) ), s.k * ( 1 - u ) * ( 1 - u ) ); else v.w = 0; } else v.w = 0; }

			// focus
			const fd = focus.target && focus.target.isVector3 ? camera.position.distanceTo( focus.target ) : focus.target && focus.target.isObject3D ? camera.position.distanceTo( focus.target.getWorldPosition( _v ) ) : + focus.target || focus.dist;
			focus.on += ( focus.want - focus.on ) * Math.min( 1, rdt * 5 ); focus.dist += ( fd - focus.dist ) * Math.min( 1, rdt * 7 ); post.focus.on = focus.on < 0.02 ? 0 : focus.on; post.focus.dist = focus.dist;
		},

		render( rdt = 0.016 ) {
			const w = game.world, a = w && w.atmosphere, moon = w && w.lights && w.lights.moon; post.moon = moon && moon.isLight ? moon : null;
			const S = post.shaft, md = ( a && a.moonDir ) || ( w && w.moonDir ); if ( md && md.isVector3 ) S.uMoonDir.value.copy( md ).normalize();
			const mc = a && a.moonColor; if ( mc && mc.isColor ) { S.uMoonCol.value.set( mc.r, mc.g, mc.b ); } if ( a && a.fogColor && a.fogColor.isColor ) { const s = game.rot ? game.rot.level || 0 : 0; S.uMistCol.value.set( a.fogColor.r * ( 1 + 0.30 * s ), a.fogColor.g * ( 1 + 0.04 * s ), a.fogColor.b * ( 1 - 0.42 * s ) ); }
			S.uDensity.value = 0.0032 * now.shaft * ( a && a.shaft !== undefined ? a.shaft : 1 ); S.uMist.value = 0.055 * now.mist * ( a && a.mist !== undefined ? a.mist : 1 );
			for ( let i = 0; i < 4; i ++ ) { const o = lamps[ i ]; if ( o && o.l.intensity > 0.05 ) { post.lightPos[ i ].set( o.l.position.x, o.l.position.y, o.l.position.z, o.l.intensity ); post.lightCol[ i ].set( o.l.color.r, o.l.color.g, o.l.color.b ); } else post.lightPos[ i ].w = 0; }

			camera.updateMatrixWorld();
			shared.tDepth.value = post.depthTexture; shared.uPix.value = 2 * Math.tan( THREE.MathUtils.degToRad( camera.fov ) / 2 ) / post.height;
			parts.uniforms.uMoonView.value.copy( S.uMoonDir.value ).transformDirection( camera.matrixWorldInverse ); parts.uniforms.uMoonCol.value.copy( S.uMoonCol.value ).multiplyScalar( 0.62 ); const dawn = game.rot ? game.rot.wash || 0 : 0; parts.uniforms.uAmb.value.set( 0.10 + 0.32 * dawn, 0.12 + 0.28 * dawn, 0.19 + 0.24 * dawn ); parts.moteU.uCam.value.setFromMatrixPosition( camera.matrixWorld );
			camera.getWorldDirection( ground.uniforms.uCamDir.value );
			parts.flush();
			post.render( rdt );
		},

		// draws everything once while the loading bar is still up, so nothing stutters in the fight
		async warmup() {
			const hidden = [], culled = [];
			scene.traverse( o => { if ( ! o.visible ) { hidden.push( o ); if ( ! o.isLight ) o.visible = true; } if ( o.frustumCulled ) { culled.push( o ); o.frustumCulled = false; } } );
			fxScene.traverse( o => { if ( ! o.visible ) { hidden.push( o ); o.visible = true; } } );
			const p = new THREE.Vector3( 0, 1, 0 ); for ( const k in debris.pools ) debris.add( k, p, new THREE.Vector3(), 0.001, 0xffffff, 0.01 ); debris.update( 0, () => 0 ); recipes.dust( p, null, 1 ); ground.add( 0, 0, - 50, 0, 1, 1, 0, 0, 0, 0 ); ground.update();
			try { if ( renderer.compileAsync ) await Promise.race( [ Promise.all( [ renderer.compileAsync( scene, camera ), renderer.compileAsync( fxScene, camera ) ] ), new Promise( r => setTimeout( r, 9000 ) ) ] ); } catch ( e ) { console.warn( 'compile', e ); }
			post.focus.on = 1; api.render( 0.016 ); post.focus.on = 0; api.render( 0.016 );
			for ( const o of hidden ) o.visible = false; for ( const o of culled ) o.frustumCulled = true; api.reset();
		},

		reset() {
			wired.reset(); parts.clear(); ground.clear(); flies.clear(); trails.clear(); debris.clear(); glints.length = 0; punch = hurt = low = flashA = 0; for ( const s of shockList ) s.t = s.life; for ( const o of lamps ) { o.t = o.life; o.I = 0; o.l.intensity = 0; } focus.want = focus.on = 0; for ( const k in carry ) carry[ k ] = 0;
		}
	};
	const _shock = new THREE.Vector2();

	const wired = wireFX( game, api );
	if ( game.settings && game.settings.onChange ) game.settings.onChange( ( k, v ) => { if ( k === 'quality' ) api.setQuality( v ); } );
	api.resize( window.innerWidth, window.innerHeight );
	post.prepare();
	return api;
}

export default createFX;
