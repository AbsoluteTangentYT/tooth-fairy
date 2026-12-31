// Listens to what happens in the fight and answers with light, dust and splinters.
// The moves of the knight call game.fx themselves; here is everything nobody else shows.
import * as THREE from 'three';

const POWER = { light: 0.8, heavy: 1.25, charged: 1.55, dash: 1.1, plunge: 1.4, coin: 1.0, riposte: 1.6, execute: 1.7 };
const V = () => new THREE.Vector3(), UP = new THREE.Vector3( 0, 1, 0 );

export function wireFX( game, fx ) {

	const bus = game.events; if ( ! bus || ! bus.on ) return { update() {}, reset() {} };
	let told = false;
	const on = ( n, f ) => bus.on( n, e => { try { f( e || {} ); } catch ( err ) { if ( ! told ) { told = true; console.error( '[fx] ' + n, err ); } } } );
	const later = ( s, f ) => ( game.after ? game.after( s, f ) : f() );
	const up = ( p, h ) => V().copy( p ).setY( p.y + h );
	const floor = p => { const q = V().copy( p ); q.y = game.world && game.world.heightAt ? game.world.heightAt( q.x, q.z ) : 0; return q; };
	const inMouth = () => game.boss && game.boss.phase === 2;

	// ---- she is hit
	on( 'boss:hit', ( { part, result, pos, dir, kind } ) => {
		const k = ( POWER[ kind ] || 1 ) * ( result === 'crit' ? 1.3 : 1 );
		fx.burst( kind === 'coin' ? 'coinArt' : 'hitBoss', pos, { dir, power: kind === 'coin' ? 0.8 : k } );
		if ( /wing/.test( part ) ) fx.burst( 'mothdust', pos, { power: 0.9 * k } );
		else if ( part === 'mask' || part === 'head' ) fx.burst( inMouth() ? 'gum' : 'porcelain', pos, { dir, power: 0.35 * k } );
		else if ( inMouth() ) fx.burst( 'gum', pos, { dir, power: 0.45 * k } );
		if ( kind === 'riposte' || kind === 'execute' || result === 'crit' ) { fx.shock( pos, 0.5 ); fx.punch( 0.3, pos ); }
	} );
	on( 'boss:stancebreak', ( { pos } ) => { const p = up( pos, 1.6 ); fx.burst( 'porcelain', p, { power: 0.9 } ); fx.shock( p, 0.9 ); fx.punch( 0.35, p ); fx.light( p, 0xffe2b0, 1.8, 0.4 ); fx.ring( pos, { radius: 7, color: 0xffd9a0, time: 0.5 } ); } );
	on( 'boss:stagger', ( { pos } ) => fx.burst( 'mothdust', up( pos, 1.2 ), { power: 0.7 } ) );
	on( 'boss:crack', ( { pos } ) => { fx.burst( 'porcelain', pos, { power: 0.5 } ); fx.light( pos, 0xffc0b0, 0.8, 0.3 ); } );
	on( 'boss:flap', ( { pos, strength = 0.5 } ) => { const f = floor( pos ); if ( pos.y - f.y < 7 ) { fx.burst( 'dust', f, { power: 0.6 + strength } ); fx.burst( 'feathers', f, { power: 0.2 + 0.3 * strength } ); } } );
	on( 'boss:bite', ( { pos, last } ) => { fx.burst( 'milk', pos, { power: last ? 1 : 0.5 } ); fx.burst( 'toothChips', pos, { power: last ? 0.9 : 0.4 } ); fx.punch( last ? 0.3 : 0.16, pos ); } );
	on( 'boss:scream', ( { pos } ) => { for ( let i = 0; i < 3; i ++ ) later( i * 0.24, () => fx.shock( pos, 1.1 - i * 0.2, 0.7 ) ); } );
	on( 'boss:beaten', ( { pos } ) => { const p = up( pos, 1.6 ); fx.burst( 'feathers', p, { power: 2.2 } ); fx.burst( 'mothdust', p, { power: 1.6 } ); fx.shock( p, 1 ); } );
	on( 'boss:death', ( { pos, paid } ) => { if ( paid ) return; const p = up( pos, 1.8 ); fx.burst( 'porcelain', p, { power: 1.6 } ); fx.burst( 'feathers', p, { power: 3 } ); fx.shock( p, 1.3, 0.8 ); fx.punch( 0.6, p ); fx.light( p, 0xfff0d0, 3, 1 ); } );
	on( 'boss:gone', ( { pos } ) => { fx.burst( 'mothdust', pos, { power: 4 } ); fx.burst( 'feathers', pos, { power: 3.5 } ); fx.light( pos, 0xffd9a0, 2.2, 1.4 ); fx.shock( pos, 0.5, 1 ); } );

	// the shaft between them: quick cuts slide off it in white, a heavy one goes through and takes the shine with it
	on( 'boss:ward', ( { pos, up: raised, turned, broken, dir } ) => {
		if ( raised ) { const w = game.boss.model && game.boss.model.points; if ( w && w.bladeBase ) fx.glint( w.bladeBase, { size: 0.9, time: 0.4 } ); return; }
		const d = dir ? V().copy( dir ).setY( 0 ).normalize() : V().copy( game.player.pos ).sub( game.boss.pos ).setY( 0 ).normalize(), side = V().set( d.z, 0.5, - d.x );
		if ( turned ) { fx.burst( 'block', pos, { dir: d, power: 1.2 } ); fx.slash( pos, side, { color: 0xdce8ff, length: 3.4, width: 0.14, time: 0.16, power: 7 } ); fx.sprite( pos, 'ring', { color: 0xdce8ff, power: 1.6, to: 2, time: 0.22 } ); }
		if ( broken ) { fx.burst( 'parry', pos, { dir: d, power: 0.7 } ); for ( const s of [ - 1, 1 ] ) fx.burst( 'sparks', pos, { dir: V().copy( side ).multiplyScalar( s ), power: 1.6 } ); fx.ring( floor( pos ), { radius: 5, color: 0xffe2b0, time: 0.45 } ); }
	} );
	on( 'boss:shorn', ( { pos } ) => { fx.burst( 'linen', pos, { power: 0.5 } ); fx.burst( 'mothdust', pos, { power: 0.5 } ); } );

	// ---- coins and teeth
	// morning: his own teeth find their way back, a little gold behind each of them
	on( 'tooth:home', ( { pos } ) => { fx.burst( 'heal', pos, { power: 0.7 } ); fx.sprite( pos, 'star', { color: 0xffe2a0, power: 5, to: 1.3, time: 0.35 } ); fx.light( pos, 0xffd9a0, 1, 0.5 ); } );
	on( 'coin:caught', ( { pos } ) => fx.burst( 'coin', pos, { power: 1.1 } ) );
	on( 'coin:pickup', ( { pos } ) => fx.burst( 'coin', up( pos, 0.4 ), { power: 0.8 } ) );
	on( 'tooth:pickup', ( { pos, rotten } ) => { if ( rotten ) { fx.burst( 'rotchips', up( pos, 0.6 ), { dir: UP, power: 0.5 } ); fx.burst( 'rotdust', up( pos, 0.5 ), { power: 1.2 } ); } else fx.burst( 'heal', up( pos, 0.6 ), { power: 0.6 } ); } );
	on( 'tooth:drop', ( { pos } ) => fx.burst( 'toothChips', pos, { power: 0.25 } ) );
	on( 'teeth:shatter', ( { pos, dir, n = 1, rotten = 0 } ) => { if ( rotten ) { fx.burst( 'rotchips', pos, { dir, power: 0.7 + 0.5 * rotten } ); fx.burst( 'goo', pos, { dir, power: 0.4 } ); if ( rotten >= n ) return; } fx.burst( 'toothChips', pos, { dir, power: 0.6 + 0.4 * n } ); fx.burst( 'sparks', pos, { dir, power: 0.9 } ); fx.sprite( pos, 'star', { color: 0xffc868, power: 4, to: 1, time: 0.25 } ); } );

	// ---- rot
	const bad = [], mouth = V(), fwd = V();
	const atMouth = () => { const b = game.boss, m = b && b.model && b.model.points && b.model.points.mouth; if ( m && m.getWorldPosition ) m.getWorldPosition( mouth ); else mouth.copy( b.pos ).setY( b.pos.y + 2.6 ); const y = b.yaw || 0; fwd.set( Math.sin( y ), - 0.25, Math.cos( y ) ).normalize(); return mouth; };
	on( 'tooth:rot', ( { pos } ) => { fx.burst( 'cough', up( pos, 0.3 ) ); fx.stain( pos, { size: 0.95 } ); } );
	on( 'boss:mark', ( { mark, clip } ) => {
		if ( mark === 'cough' ) { atMouth(); fx.burst( 'rotdust', mouth, { dir: fwd, power: 0.7 } ); }
		if ( clip !== 'gag' ) return;
		if ( mark === 'choke' ) { atMouth(); fx.burst( 'rotdust', mouth, { dir: fwd, power: 0.9 } ); }
		if ( mark === 'retch' ) { atMouth(); fx.burst( 'goo', mouth, { dir: fwd, power: 0.8 } ); }
		if ( mark === 'spit' ) { atMouth(); fx.burst( 'goo', mouth, { dir: fwd, power: 1.5 } ); fx.burst( 'rotchips', mouth, { dir: fwd, power: 1.1 } ); fx.punch( 0.18, mouth ); }
	} );
	on( 'rot:stage', ( { stage = 1, pos } ) => { for ( let i = 0; i < 3 + stage; i ++ ) { const a = i * 2.4 + stage, r = 0.8 + i * 0.55; fx.stain( V().set( pos.x + Math.sin( a ) * r, 0, pos.z + Math.cos( a ) * r ), { size: 0.9 + 0.25 * stage, time: 40 } ); } fx.burst( 'rotdust', up( pos, 0.3 ), { power: 1.2 + 0.4 * stage } ); } );
	on( 'rot:wash', () => { fx.ground.dry( 3.5 ); bad.length = 0; } );

	// it comes off her where she goes, and splashes when he steps into it
	const was = V(); let gone = 0;
	on( 'player:step', ( { pos } ) => { if ( fx.ground.foul( pos.x, pos.z ) ) fx.burst( 'drip', up( pos, 0.08 ), { power: 1.5 } ); } );
	function trailing( dt, clean ) {
		const b = game.boss, her = game.rot.her || 0; if ( ! b || ! b.pos || her < 0.22 || clean < 0.5 ) return;
		const way = was.distanceTo( b.pos ); was.copy( b.pos ); if ( way > 3 || b.pos.y - floor( b.pos ).y > 0.7 ) return;
		gone += way; if ( gone < 2.6 - 1.1 * her ) return; gone = 0;
		const p = floor( b.pos ); p.x += ( Math.random() - 0.5 ) * 0.9; p.z += ( Math.random() - 0.5 ) * 0.9;
		fx.stain( p, { size: 0.45 + 0.75 * her, time: 14 + 8 * her, power: 0.7 + 0.4 * her, delay: 0.25 } ); fx.burst( 'drip', up( p, 0.7 ), { power: 1 + 4 * her } );
	}

	function rotting( dt ) {
		const fl = fx.flies, R = game.rot, him = game.player && game.player.pos; fl.begin();
		if ( R && game.state !== 'title' ) {
			const clean = 1 - Math.min( 1, ( R.wash || 0 ) * 2.5 ); trailing( dt, clean );
			if ( game.teeth && game.teeth.list ) for ( const it of game.teeth.list ) if ( it.kind === 'tooth' && it.bad > 0.72 && it.state === 'ground' && ! it.fly ) {
				const d = him ? him.distanceTo( it.pos ) : 9; fl.at( 'tooth' + it.id, it.pos.x, it.pos.y + 0.32, it.pos.z, Math.min( 1, ( it.bad - 0.6 ) * 2.5 ) * clean, 0.38, 0.30, d < 1.7 ? 1 : 0 );
			}
			const worn = game.teeth && game.teeth.row ? game.teeth.row.filter( k => k === 'rot' ).length : 0;   // bad teeth in his own mouth: they follow him
			if ( him && worn && game.player.alive !== false ) fl.at( 'him', him.x, him.y + 1.72, him.z, Math.min( 1, 0.3 + worn * 0.25 ) * clean, 0.44, 0.34, 0 );
			if ( game.boss && game.boss.pos && R.her > 0.3 ) { atMouth(); fl.at( 'her', mouth.x, mouth.y - 0.5, mouth.z, Math.min( 1, ( R.her - 0.25 ) * 1.3 ) * clean, 0.85, 0.65, 0 ); }
			for ( const b of bad ) fl.at( b, b.pos.x, b.pos.y + 0.4, b.pos.z, 0.75 * clean, 0.7 + 0.2 * b.size, 0.5, 0 );
			// where the light has just been, what was dirt goes up as motes
			if ( R.wash > 0.02 && R.wash < 0.98 ) { const w = fx.post.wash, c = game.camera.position; for ( let i = 0; i < 3; i ++ ) { const s = ( Math.random() - 0.5 ) * 46, m = c.x * - w.y + c.z * w.x + s, z = w.z + Math.random() * 2, q = floor( V().set( w.x * z - w.y * m, 0, w.y * z + w.x * m ) ); q.y += 0.3 + Math.random(); fx.emit( 'motes', q, 60, dt, { spread: 1.2, color: 0xffd9a0 } ); } }
		}
		fl.end( dt );
	}

	// ---- bad teeth in the air: cut at her, spat at him, sent back into her mouth
	const air = new Map(), from = V(), lo = V(), hi = V();
	on( 'tooth:bat', ( { pos, dir } ) => { fx.burst( 'rotchips', pos, { dir, power: 0.7 } ); fx.burst( 'rotdust', pos, { dir, power: 0.8 } ); fx.sprite( pos, 'star', { color: 0xffe6b8, power: 4, to: 1.5, time: 0.16 } ); fx.slash( pos, dir, { color: 0xffe6b8, length: 2.4, width: 0.10, time: 0.12, power: 4 } ); } );
	on( 'tooth:splat', ( { pos, dir, result } ) => { if ( result !== 'miss' ) fx.burst( 'splat', pos, { dir, power: 1 } ); } );
	on( 'tooth:burst', ( { pos } ) => { fx.burst( 'cough', up( floor( pos ), 0.2 ), { power: 0.7 } ); fx.stain( pos, { size: 0.9 } ); } );
	on( 'spit:back', ( { pos } ) => { fx.burst( 'rotchips', pos, { power: 0.8 } ); fx.sprite( pos, 'star', { color: 0xffffff, power: 7, to: 2.6, time: 0.2 } ); fx.sprite( pos, 'ring', { color: 0xdfe8ff, power: 1.6, to: 2.2, time: 0.25 } ); fx.punch( 0.3, pos ); } );
	on( 'spit:volley', ( { pos } ) => { fx.burst( 'mothdust', pos, { power: 1.4 } ); fx.burst( 'rotdust', pos, { power: 0.9 } ); fx.shock( pos, 0.8 ); fx.sprite( pos, 'star', { color: 0xffffff, power: 6, to: 2.4, time: 0.2 } ); } );
	on( 'spit:home', ( { pos, n = 1 } ) => { fwd.copy( pos ).sub( game.boss.pos ).setY( 0.2 ).normalize(); fx.burst( 'splat', pos, { dir: fwd.clone().negate(), power: 1 + 0.25 * n } ); fx.burst( 'goo', pos, { dir: fwd, power: 0.9 } ); fx.punch( 0.45, pos ); } );

	function wake( key, it, home, comes, dt ) {
		let a = air.get( key ); if ( ! a ) { a = { last: V().copy( it.pos ), left: 0, home, told: false, trail: null }; air.set( key, a ); }
		a.seen = true; if ( a.home !== home ) { a.home = home; a.told = false; if ( a.trail ) a.trail.stop(); a.trail = null; }
		if ( ! a.trail ) a.trail = fx.trail( home ? { color: 0xf4f8ff, color2: 0x9db4e8, life: 0.30, power: 1.7 } : { color: 0xb98a4a, color2: 0x4a2c12, life: 0.36, power: 0.55 } ).set( { dark: home ? 0.2 : 0.5, rot: home ? 0.5 : 1 } );
		if ( dt <= 0 ) return;
		a.trail.push( lo.copy( it.pos ).setY( it.pos.y - 0.20 ), hi.copy( it.pos ).setY( it.pos.y + 0.13 ) );
		const way = a.last.distanceTo( it.pos ); if ( way > 6 ) { a.last.copy( it.pos ); return; }
		for ( a.left += way; a.left > 0.22; a.left -= 0.22 ) { from.lerpVectors( it.pos, a.last, Math.min( 1, a.left / Math.max( way, 0.001 ) ) ); fx.burst( 'wake', from, { power: 1 } ); }
		a.last.copy( it.pos );
		// it comes at him: the white star says when, like on everything of hers that can be turned
		if ( comes && ! a.told ) { const t = up( game.player.pos, 1.1 ).distanceTo( it.pos ) / Math.max( 1, it.vel.length() ); if ( t < 0.42 ) { a.told = true; fx.glint( it.pos, { follow: true, size: 0.9, time: 0.34 } ); } }
	}
	function flying( dt ) {
		for ( const a of air.values() ) a.seen = false;
		if ( game.teeth && game.teeth.list ) for ( const it of game.teeth.list ) if ( it.shot ) wake( 't' + it.id, it, false, false, dt ); else if ( it.fly && it.fly.who === 'home' ) fx.emit( 'motes', it.pos, 34, dt, { spread: 0.08, color: 0xffd9a0 } );
		const hz = game.boss && game.boss.hazards; if ( hz && hz.coins ) for ( const c of hz.coins ) if ( c.rotten ) wake( c.id, c, !! c.back, ! c.back, dt );
		for ( const [ k, a ] of air ) if ( ! a.seen ) { if ( a.trail ) a.trail.stop(); air.delete( k ); }
	}

	// ---- him
	on( 'player:death', ( { pos } ) => fx.burst( 'death', up( pos, 0.9 ) ) );
	// blade on blade: a cross of light where they met, and a shower that lies on the linen for a moment
	on( 'player:clash', ( { pos, hit, kind, thrown } ) => {
		if ( thrown ) return; const k = kind === 'charge' ? 1.3 : 1, d = hit && hit.dir ? V().copy( hit.dir ).setY( 0 ).normalize() : V().set( 0, 0, 1 ), side = V().set( d.z, 0, - d.x );
		fx.slash( pos, V().copy( side ).setY( 0.9 ), { color: 0xfff2d8, length: 5.5 * k, width: 0.22, time: 0.2, power: 9 } ); fx.slash( pos, V().copy( side ).setY( - 0.7 ), { color: 0xdce8ff, length: 6.5 * k, width: 0.22, time: 0.24, power: 9 } );
		for ( const s of [ - 1, 1 ] ) fx.burst( 'sparks', pos, { dir: V().copy( side ).multiplyScalar( s ).setY( 0.5 ), power: 1.8 * k } );
		fx.sprite( pos, 'ring', { color: 0xffe2b0, power: 2, to: 3.6 * k, time: 0.3 } ); fx.ring( floor( pos ), { radius: 5 * k, color: 0xffe2b0, time: 0.4 } ); fx.burst( 'dust', floor( pos ), { power: 1.3 } );
	} );
	on( 'player:graze', ( { pos, dir } ) => fx.burst( 'linen', up( pos, 1.0 ), { dir, power: 0.5 } ) );
	// her finger between his teeth: white when, and what comes of it
	on( 'player:bitesoon', ( { pos, time = 0.42 } ) => fx.glint( pos, { size: 1.1, time } ) );
	on( 'player:bite', ( { pos } ) => { fx.burst( 'porcelain', pos, { power: 0.25 } ); fx.burst( 'rotchips', pos, { power: 0.6 + ( game.rot ? game.rot.her : 0 ) } ); fx.sprite( pos, 'star', { color: 0xffffff, power: 7, to: 2.4, time: 0.2 } ); fx.shock( pos, 0.7 ); fx.punch( 0.35, pos ); } );
	on( 'player:under', ( { pos } ) => { const p = floor( pos ); fx.burst( 'dust', p, { power: 1.8 } ); fx.burst( 'linen', up( p, 0.2 ), { dir: UP, power: 0.8 } ); fx.burst( 'feathers', up( p, 0.5 ), { power: 0.6 } ); } );
	on( 'player:perfect', ( { pos } ) => fx.burst( 'perfect', pos ) );
	on( 'player:guardbreak', ( { pos } ) => { fx.burst( 'block', pos, { power: 1.6 } ); fx.shock( pos, 0.5 ); fx.punch( 0.4, pos ); } );

	// turned with the edge, not the flat: the linen jumps under him and it rings out over the bed
	on( 'player:parry', ( { pos, hit, grade } ) => {
		if ( grade !== 'clean' ) return; const p = floor( pos ), d = hit && hit.dir ? V().copy( hit.dir ).setY( 0 ).normalize() : V().set( 0, 0, 1 );
		fx.ring( p, { radius: 8, color: 0xffe6b8, time: 0.55, power: 3 } ); fx.ring( p, { radius: 4, color: 0xffffff, time: 0.3, delay: 0.06 } ); fx.burst( 'dust', p, { power: 1.6 } ); fx.burst( 'linen', up( p, 0.2 ), { dir: UP, power: 0.8 } );
		fx.slash( pos, V().set( d.z, 0.25, - d.x ), { color: 0xfff4dc, length: 9, width: 0.16, time: 0.26, power: 8 } ); fx.shock( pos, 0.7 );
	} );
	// one tooth left: his blade burns with everything he has
	let blaze = 0; const flame = V();
	on( 'player:last', ( { on: last } ) => { if ( ! last || ! game.player ) return; const w = game.player.weapon; fx.sprite( w.tip, 'star', { color: 0xffe2a0, power: 7, to: 2.6, time: 0.4 } ); fx.sprite( w.base, 'ring', { color: 0xffc868, power: 2, to: 2.4, time: 0.45 } ); fx.burst( 'sparks', w.tip, { dir: UP, power: 1.6 } ); fx.light( w.base, 0xffcf80, 1.8, 0.7 ); } );
	function burning( dt ) {
		const p = game.player, want = game.combat && game.combat.last && p && p.alive !== false && game.state === 'fight' ? 1 : 0; blaze += Math.sign( want - blaze ) * Math.min( Math.abs( want - blaze ), dt * 3 );
		if ( blaze <= 0 || dt <= 0 ) return; const w = p.weapon;
		for ( let i = 0; i < 4; i ++ ) fx.emit( 'burn', flame.lerpVectors( w.base, w.tip, 0.12 + 0.88 * Math.random() ), 32 * blaze, dt );
		fx.emit( 'sparks', w.tip, 5 * blaze, dt, { dir: UP } );
		if ( Math.random() < dt * 5 ) fx.light( flame.lerpVectors( w.base, w.tip, 0.6 ), 0xffc46a, 0.7 * blaze, 0.45 );
	}

	// ---- the bed
	on( 'prop:break', ( { kind, pos, size = 1, rotten } ) => {
		if ( rotten ) { const k = Math.min( 1.7, 0.55 + size * 0.45 ); fx.burst( 'crumble', pos, { power: k } ); if ( bad.length > 5 ) bad.shift(); bad.push( { pos: floor( pos ), size } ); return; }
		if ( kind === 'coins' ) { fx.burst( 'coin', pos, { power: 1.3 } ); return; }
		const k = Math.min( 1.6, 0.5 + size * 0.4 ); fx.burst( 'toothChips', pos, { power: k } ); fx.burst( 'dust', floor( pos ), { power: 1.4 * k } ); fx.burst( 'porcelain', pos, { power: 0.4 * k } );
	} );
	// the stones he gets for dying come up through the sheet; what falls out of the jaw above is rotten to the root
	on( 'grave:rise', ( { pos } ) => { const p = floor( pos ); fx.burst( 'linen', up( p, 0.2 ), { dir: UP, power: 1.4 } ); fx.burst( 'dust', p, { power: 2 } ); fx.burst( 'feathers', up( p, 0.4 ), { dir: UP, power: 0.8 } ); fx.ring( p, { radius: 3.2, color: 0xa9bcff, time: 0.7, power: 1.2 } ); } );
	on( 'tooth:dug', ( { pos, rotten } ) => { fx.burst( rotten ? 'rotchips' : 'toothChips', pos, { dir: UP, power: 1 } ); fx.burst( rotten ? 'rotdust' : 'dust', pos, { power: 1.2 } ); if ( rotten ) fx.stain( pos, { size: 0.8 } ); } );
	on( 'maw:loose', ( { pos } ) => { fx.burst( 'gum', pos, { power: 1.4 } ); fx.burst( 'rotchips', pos, { power: 2 } ); } );
	on( 'maw:land', ( { pos } ) => { const p = floor( pos ); fx.burst( 'crumble', pos, { power: 1.6 } ); fx.stain( p, { size: 2.6, time: 40 } ); fx.shock( pos, 0.9 ); fx.punch( 0.4, pos ); } );
	on( 'maw:tooth', ( { pos } ) => { fx.burst( 'land', floor( pos ), { power: 1.7 } ); fx.burst( 'gum', pos, { dir: UP, power: 1.6 } ); fx.burst( 'linen', pos, { dir: UP, power: 1.6 } ); } );

	// ---- ribbons behind her weapon, her claws and her wing tips
	const R = {
		blade: fx.ribbon( { color: 0xeaf0ff, color2: 0x7f7dff, life: 0.22, power: 1.5, dark: 0.12, edge: 7 } ),
		claw: fx.ribbon( { color: 0xffe0d8, color2: 0xb04a5a, life: 0.13, power: 0.9, dark: 0.10 } ),
		wl: fx.ribbon( { color: 0xd8c8ff, color2: 0x5a4a9a, life: 0.34, power: 0.5, dark: 0 } ),
		wr: fx.ribbon( { color: 0xd8c8ff, color2: 0x5a4a9a, life: 0.34, power: 0.5, dark: 0 } )
	};
	const rel = V(), S = {}; for ( const k in R ) S[ k ] = { a: V(), b: V(), last: V(), near: V(), v: 0, on: false, fresh: true };
	on( 'boss:attack', e => R.blade.set( e.unblockable ? { color: 0xffc0b8, color2: 0xe02838, power: 1.7 } : { color: 0xeaf0ff, color2: 0x7f7dff, power: 1.5 } ) );

	// the hook of her scaler, from where the shank bends to the needle (in the space of the staff, see buildWeapon in body.js)
	const HOOK = new THREE.CatmullRomCurve3( [ [ 2.92, 0.08 ], [ 3.0, 0.42 ], [ 2.93, 0.8 ], [ 2.74, 1.12 ], [ 2.45, 1.36 ] ].map( ( [ y, z ] ) => new THREE.Vector3( 0, y, z ) ) ).getPoints( 6 ), hook = HOOK.map( V );

	function ribbon( k, base, tip, dt, from, to, narrow ) {
		if ( ! base || ! tip || ! tip.getWorldPosition ) return;
		const s = S[ k ]; tip.getWorldPosition( s.b ); base.getWorldPosition( s.a );
		if ( narrow ) s.a.lerpVectors( s.b, s.a, narrow );
		if ( s.fresh ) { s.last.copy( s.b ); s.near.copy( s.b ).sub( game.boss.pos ); s.fresh = false; return; }
		if ( dt <= 0 ) return;
		const v = Math.min( s.last.distanceTo( s.b ), s.near.distanceTo( rel.copy( s.b ).sub( game.boss.pos ) ) * 1.25 ) / dt; s.last.copy( s.b ); s.near.copy( rel ); s.v += ( v - s.v ) * 0.5;   // measured against her body: a swing, not a stroll
		if ( v > 110 ) { R[ k ].stop(); s.on = false; s.v = 0; return; }   // she was moved, not swung
		const hard = Math.min( 1, Math.max( 0, ( s.v - to ) / ( from - to ) ) );
		if ( hard <= 0 ) { if ( s.on ) { s.on = false; R[ k ].stop(); } return; }
		s.on = true; if ( k !== 'blade' ) { R[ k ].lay( [ s.a, s.b ], hard ); return; }
		for ( let i = 0; i < hook.length; i ++ ) hook[ i ].copy( HOOK[ i ] ).applyMatrix4( tip.parent.matrixWorld );
		R.blade.lay( hook, hard );
	}

	return {
		update( dt ) {
			rotting( dt ); flying( dt ); burning( dt );
			const b = game.boss, p = b && b.model && b.model.points; if ( ! p || game.state === 'title' ) return;
			R.blade.set( { rot: game.rot ? 0.9 * game.rot.her * ( 1 - ( game.rot.wash || 0 ) ) : 0 } );
			ribbon( 'blade', p.bladeBase, p.bladeTip, dt, 19, 8 );
			ribbon( 'claw', p.core, p.palmL, dt, 15, 9, 0.22 );
			ribbon( 'wl', p.core, p.wingTipL, dt, 15, 9, 0.10 ); ribbon( 'wr', p.core, p.wingTipR, dt, 15, 9, 0.10 );
		},
		reset() { bad.length = 0; gone = blaze = 0; for ( const a of air.values() ) if ( a.trail ) a.trail.stop(); air.clear(); for ( const k in S ) { S[ k ].fresh = true; S[ k ].on = false; S[ k ].v = 0; } }
	};
}
