// Everything written on the screen.
const $ = s => document.querySelector(s);
const TOOTH = '<svg viewBox="0 0 40 52"><path class="gum" d="M4 12 Q20 -2 36 12 L36 0 L4 0Z"/><path class="t" d="M7 11 C3 22 6 34 10 45 C12 51 16 50 17 43 C18 38 22 38 23 43 C24 50 28 51 30 45 C34 34 37 22 33 11 C29 5 24 8 20 8 C16 8 11 5 7 11Z"/><path class="s" d="M11 15 C10 23 11 30 13 36" /></svg>';
export class UI {
  constructor(G) { this.G = G; this.el = {}; for (const e of document.querySelectorAll('[id]')) this.el[e.id] = e; this.teeth = []; for (let i = 0; i < 10; i++) { const d = document.createElement('i'); d.innerHTML = TOOTH; const u = (i - 4.5) / 4.5; d.style.transform = `translateY(${-u * u * 13}px) rotate(${-u * 7}deg)`; this.el.teeth.append(d); this.teeth.push(d); } this.shown = 10; this.sayT = 0; this.hintT = 0; this.dmgN = 0; this.dmgT = 0; this.bh = 1; this.mi = 0; this.cs = -1; }
  key(a) { const pad = this.G.input.device === 'pad'; return { light: pad ? 'RB' : 'Left click', heavy: pad ? 'RT' : 'E', roll: pad ? 'B' : 'Space', guard: pad ? 'LB' : 'Right click', coin: pad ? 'X' : 'F', bait: pad ? 'Y' : 'R', ok: pad ? 'A' : 'Enter', sprint: pad ? 'hold B' : 'Shift' }[a]; }
  k(a) { return `<kbd>${this.key(a)}</kbd>`; }
  say(who, t, d = 3.2) { this.el.say.textContent = t; this.el.say.className = who ? 'on her' : 'on'; this.sayT = d; }
  hint(h, d = 6) { this.el.hint.innerHTML = h; this.el.hint.classList.add('on'); this.hintT = d; }
  dmg(n) { this.dmgN = (this.dmgT > 0 ? this.dmgN : 0) + n; this.dmgT = 1.3; this.el.bdmg.textContent = this.dmgN; }
  tired() { this.el.st.classList.remove('no'); void this.el.st.offsetWidth; this.el.st.classList.add('no'); }
  noCoin() { this.el.coins.classList.remove('no'); void this.el.coins.offsetWidth; this.el.coins.classList.add('no'); if (!this.told) { this.told = true; this.hint('No silver. When she takes one of your teeth, she leaves a coin.', 4); } }
  danger(b) { const p = b.tipP, f = this.G.fx; f.dot(p.x, p.y, p.z, 0, 0, 0, 5, 0.15, 0.2, 1.9, 0.45, 0, 0, -0.6); f.sparks(p, 26, 7, [5, 0.3, 0.4]); this.G.world.pop(p.x, p.y, p.z, 0xff2030, 50); }
  card(t, s, d = 4) { this.el.cardt.textContent = t; this.el.cards.textContent = s; this.el.card.classList.add('on'); this.cardT = d; }
  big(t, s, cls) { this.el.bigt.textContent = t; this.el.bigs.textContent = s || ''; this.el.big.className = 'on ' + (cls || ''); }
  noBig() { this.el.big.className = ''; }
  hud(v) { this.el.hud.classList.toggle('on', v); }
  update(dt, G) {
    const p = G.player, b = G.boss, e = this.el; if (this.sayT > 0 && (this.sayT -= dt) <= 0) e.say.className = e.say.className.replace('on', ''); if (this.hintT > 0 && (this.hintT -= dt) <= 0) e.hint.classList.remove('on'); if (this.cardT > 0 && (this.cardT -= dt) <= 0) e.card.classList.remove('on'); this.dmgT -= dt; e.bdmg.style.opacity = this.dmgT > 0 ? 1 : 0;
    if (p.teeth !== this.shown) { for (let i = 0; i < 10; i++) { const on = i < p.teeth, was = i < this.shown; const t = this.teeth[i]; if (on !== was) { t.className = on ? 'in' : 'out'; } } this.shown = p.teeth; e.teeth.classList.toggle('low', p.teeth <= 3); }
    e.stf.style.transform = `scaleX(${Math.max(0, p.st) / 100})`; e.stf.style.opacity = p.st < 0 ? 0.4 : 1; if (this.cs !== p.coins) { this.cs = p.coins; e.coins.innerHTML = [0, 1, 2].map(i => `<b class="${i < p.coins ? 'on' : ''}"></b>`).join(''); }
    this.bh += (b.hp / b.maxHp - this.bh) * Math.min(1, dt * 12); e.bhp.style.transform = `scaleX(${this.bh})`; e.bgh.style.transform = `scaleX(${b.showHp})`; e.bpo.style.transform = `scaleX(${b.post / 100})`; e.bpo.classList.toggle('full', b.state === 'stagger' && !b.fell);
    const ex = G.state === 'fight' && !G.cine && b.state === 'stagger' && !b.fell && b.t > 0.3; e.prompt.classList.toggle('on', ex); if (ex) { const near = b.canExtract(p); const h = near ? `${this.k('light')} ${b.down ? 'Take her last tooth' : 'Pull one of hers'}` : 'Get close'; if (this.ph !== h) { this.ph = h; e.prompt.innerHTML = h; } }
    const lk = G.state === 'fight' && G.locked && !G.cine && b.state !== 'phase'; e.lock.style.display = lk ? 'block' : 'none'; if (lk) { const v = b.P.torso.position.clone(); v.project(G.eng.cam); if (v.z < 1) e.lock.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px,${(-v.y * 0.5 + 0.5) * innerHeight}px)`; }
  }
  // menus: a list of rows, moved through with keys, mouse or controller
  menu(title, rows, o = {}) { this.rows = rows; this.mi = Math.max(0, o.i ?? rows.findIndex(r => r.go || r.set)); this.mo = o; const m = this.el.menu; m.className = 'on ' + (o.cls || ''); m.innerHTML = (title ? `<h2>${title}</h2>` : '') + (o.html || '') + '<ul>' + rows.map((r, i) => `<li data-i="${i}">${r.t}${r.val ? `<em>${r.val()}</em>` : ''}${r.sub ? `<small>${r.sub}</small>` : ''}</li>`).join('') + '</ul>'; m.querySelectorAll('li').forEach(li => { const i = +li.dataset.i; li.onmouseenter = () => { if (this.mi !== i) { this.mi = i; this.mark(); this.G.audio.ui(); } }; li.onclick = ev => { this.mi = i; const r = this.rows[i]; if (r.set) { const b = li.getBoundingClientRect(); r.set(ev.clientX < b.left + b.width * 0.5 ? -1 : 1); this.redraw(); } else this.pick(); }; }); this.mark(); }
  redraw() { this.el.menu.querySelectorAll('li').forEach((li, i) => { const r = this.rows[i]; if (r.val) li.querySelector('em').textContent = r.val(); }); this.G.audio.ui(); }
  mark() { this.el.menu.querySelectorAll('li').forEach((l, i) => l.classList.toggle('sel', i === this.mi)); }
  pick() { const r = this.rows[this.mi]; this.G.audio.start(); this.G.audio.ui(1); if (r?.go) r.go(); else if (r?.set) { r.set(1); this.redraw(); } }
  nav(list) { if (!this.rows) return; for (const n of list) { const L = this.rows.length; if (n === 'up' || n === 'down') { this.mi = (this.mi + (n === 'up' ? L - 1 : 1)) % L; this.mark(); this.G.audio.ui(); } else if (n === 'left' || n === 'right') { const r = this.rows[this.mi]; if (r.set) { r.set(n === 'left' ? -1 : 1); this.redraw(); } } else if (n === 'ok') { this.pick(); return; } else if (n === 'back' && this.mo.back) { this.G.audio.ui(); this.mo.back(); return; } } }
  close() { this.rows = null; this.el.menu.className = ''; }
}
