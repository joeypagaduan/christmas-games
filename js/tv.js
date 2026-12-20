// The TV screen: a 1920 x 1080 stage scaled to fit any screen (laptop, cast tab, mirrored phone, smart TV).
// Shows the leaderboard or the sleigh race between games, the game being played, results as they're saved,
// bonuses, and the finale. Read-only: anyone with the link can watch.
import { esc, keepAwake } from './util.js';
import * as SC from './score.js';
import * as FX from './fx.js';

let T, root;
const AUTO_SWITCH = 25000; // between games, Auto swaps the leaderboard and the sleigh race this often

export function start(el, fb, code) {
  root = el;
  T = { code: code, party: undefined, entries: [], prev: null, autoView: 'board', autoAt: Date.now(), seenShow: null, firstShow: true,
    showing: null, showTimer: null, finaleStep: -1, layoutKey: '', bannerTimer: null };
  document.body.className = 'tvmode';
  root.innerHTML = '<div class="tvwrap"><div class="stage" id="stage"><div class="sky"><i class="moon"></i><i class="glow"></i></div>' +
    '<div class="lights" aria-hidden="true">' + bulbs() + '</div>' +
    '<header class="tv-title"><h1 id="ttl" class="festive"></h1></header><main id="tvmain"></main><footer class="lineup" id="lineup"></footer>' +
    '<div id="banner" class="banner"></div><div id="floats"></div><div id="ov"></div><canvas id="fx" aria-hidden="true"></canvas></div>' +
    '<div class="tv-ctrls" id="ctrls"><button id="snd">\u{1F50A} Turn on sound</button><button id="fs">\u26F6 Full screen</button><a href="#">Exit</a></div></div>';
  FX.initFx(document.getElementById('fx'));
  fit(); window.addEventListener('resize', fit);
  keepAwake();
  const offP = fb.watchParty(code, p => { T.party = p; update(); }, err => { document.getElementById('tvmain').innerHTML = '<div class="tv-msg">Couldn\u2019t load the party: ' + esc(err.message) + '</div>'; });
  const offE = fb.watchEntries(code, list => { T.entries = list; update(); });
  // sound needs a tap first (browsers' rule); full screen; controls hide when the mouse is still
  const ctrls = document.getElementById('ctrls');
  document.getElementById('snd').onclick = e => { e.stopPropagation(); if (FX.unlockSound()) { FX.sound('bells'); update(); } };
  document.getElementById('fs').onclick = e => { e.stopPropagation(); const d = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else if (d.requestFullscreen) d.requestFullscreen().catch(() => {}); };
  const wake = () => { ctrls.classList.add('show'); document.body.classList.remove('idle'); clearTimeout(T.idle); T.idle = setTimeout(() => { ctrls.classList.remove('show'); document.body.classList.add('idle'); }, 3500); };
  const unlock = () => { if (FX.unlockSound()) update(); };
  document.addEventListener('mousemove', wake); document.addEventListener('pointerdown', wake); document.addEventListener('pointerdown', unlock);
  wake();
  const clock = setInterval(tickTvClock, 100);
  const timer = setInterval(() => {
    const p = T.party; if (!p) return;
    if ((p.tv || {}).view === 'auto' && !p.live && Date.now() - T.autoAt > AUTO_SWITCH) { T.autoView = T.autoView === 'board' ? 'sleigh' : 'board'; T.autoAt = Date.now(); update(); }
  }, 1000);
  return () => {
    offP(); offE(); clearInterval(timer); clearInterval(clock); window.removeEventListener('resize', fit);
    document.removeEventListener('mousemove', wake); document.removeEventListener('pointerdown', wake); document.removeEventListener('pointerdown', unlock);
  };
}

function fit() {
  const s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080), st = document.getElementById('stage');
  if (st) st.style.transform = 'translate(-50%,-50%) scale(' + s + ')';
}
function bulbs() {
  let h = '';
  for (let i = 0; i < 34; i++) h += '<i style="--i:' + i + ';left:' + (i * 58 + 18) + 'px;top:' + Math.round(22 + 16 * Math.sin(i * 0.55)) + 'px"></i>';
  return '<svg class="wire" viewBox="0 0 1920 60" preserveAspectRatio="none"><path d="' + Array.from({ length: 35 }, (_, i) => (i ? 'L' : 'M') + (i * 58 + 18 + 7) + ' ' + Math.round(22 + 16 * Math.sin(i * 0.55))).join(' ') + '" /></svg>' + h;
}

/* ----- what to show ----- */
function update() {
  const p = T.party, main = document.getElementById('tvmain');
  if (!main) return;
  if (p === undefined) { main.innerHTML = '<div class="tv-msg">Loading\u2026</div>'; return; }
  if (p === null) { main.innerHTML = '<div class="tv-msg">No party with code ' + esc(T.code) + '</div>'; return; }
  const o = p.opts || {}, tv = p.tv || {};
  FX.setLite(o.lite); FX.setSound(o.sound !== false);
  document.getElementById('snd').style.display = o.sound !== false && !FX.soundReady() ? '' : 'none';
  document.getElementById('ttl').textContent = p.title || '';
  document.body.classList.toggle('lite', !!o.lite);
  const rows = SC.standings(p.players, T.entries), gs = SC.gameList(p.games), live = p.live && (p.games || {})[p.live];
  const view = live ? 'game' : tv.view === 'board' || tv.view === 'sleigh' ? tv.view : T.autoView;
  const key = view + '|' + (live ? live.id : '') + '|' + rows.length + '|' + (rows.length > 10 ? 2 : 1);
  if (key !== T.layoutKey) {
    T.layoutKey = key;
    main.className = 'v-' + view;
    main.innerHTML = view === 'game' ? '<section class="gamecard" id="gamecard"></section><section class="side"><h2 class="side-h">Leaderboard</h2><div class="board compact" id="board"></div></section>'
      : view === 'sleigh' ? '<section class="race" id="race"></section>'
      : '<section class="boardwrap"><div class="board" id="board"></div></section><section class="side" id="upnext"></section>';
  }
  if (view === 'game') gameCard(live, p);
  if (view === 'sleigh') race(rows, o);
  else boardRows(document.getElementById('board'), rows, o, view === 'game');
  if (view === 'board') upNext(gs, p);
  lineup(gs, p);
  changes(rows);
  scoreNews(p);
  shows(p, rows);
  tickTvClock();
}

/* ----- leaderboard: ornament rows that slide into place ----- */
const HAT = '<svg class="hat" viewBox="0 0 64 48" aria-hidden="true"><path d="M8 38 C14 14 34 2 50 10 C56 13 58 22 56 28 L46 24 C42 20 36 20 30 26 Z" fill="#d62839"/><rect x="4" y="34" width="50" height="12" rx="6" fill="#fff"/><circle cx="56" cy="28" r="7" fill="#fff"/></svg>';
const orn = (p, extra) => '<span class="orn" style="--c:' + esc(p.color || '#c33') + '"><i class="cap"></i><span class="e">' + esc(p.emoji || '') + '</span>' + (extra || '') + '</span>';
function boardRows(box, rows, o, compact) {
  if (!box) return;
  const old = {};
  box.querySelectorAll('.row').forEach(r => { old[r.dataset.id] = { x: r.offsetLeft, y: r.offsetTop }; });
  const max = Math.max(1, ...rows.map(r => r.total)), top = rows.length && rows[0].total > 0 ? rows[0].total : null;
  const minT = rows.length ? rows[rows.length - 1].total : 0, coal = o.coal !== false && rows.length >= 3 && top !== null && minT < top;
  const half = Math.ceil(rows.length / 2);
  box.style.setProperty('--n', rows.length > 10 && !compact ? half : rows.length);
  box.classList.toggle('two', rows.length > 10 && !compact);
  const html = rows.map(r => '<div class="row' + (r.rank === 1 && top !== null ? ' lead' : '') + '" data-id="' + r.id + '"><span class="rk">' + r.rank + '</span>' +
    orn(r, r.rank === 1 && top !== null ? HAT : '') + '<b class="nm">' + esc(r.name) + (coal && r.total === minT ? ' <span class="coal" title="Lump of coal">\u{1FAA8}</span>' : '') + '</b>' +
    '<span class="cbar"><i style="width:' + Math.max(0, r.total / max * 100) + '%"></i></span><span class="tot">' + r.total + '</span></div>').join('') ||
    '<div class="tv-msg small">Players will appear here</div>';
  if (box.dataset.h === html) return; // nothing changed: leave it, so animations already running carry on
  box.dataset.h = html; box.innerHTML = html;
  // slide each row from where it was to where it is now
  box.querySelectorAll('.row').forEach(r => {
    const was = old[r.dataset.id]; if (!was) return;
    const dx = was.x - r.offsetLeft, dy = was.y - r.offsetTop;
    if (!dx && !dy) return;
    r.style.transition = 'none'; r.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    requestAnimationFrame(() => requestAnimationFrame(() => { r.style.transition = ''; r.style.transform = ''; }));
  });
}

/* ----- score changes: +N floats up, sparkle when someone climbs ----- */
function changes(rows) {
  const now = {}, rank = {};
  rows.forEach(r => { now[r.id] = r.total; rank[r.id] = r.rank; });
  const prev = T.prev; T.prev = { tot: now, rank: rank };
  if (!prev) return;
  let up = false;
  rows.forEach(r => {
    const d = Math.round((r.total - (prev.tot[r.id] || 0)) * 100) / 100;
    if (!d) return;
    const el = document.querySelector('#board .row[data-id="' + r.id + '"]') || document.querySelector('.sleigh[data-id="' + r.id + '"]');
    if (el) {
      el.classList.remove('bump', 'drop', 'climb'); void el.offsetWidth;
      el.classList.add(d > 0 ? 'bump' : 'drop');
      if (prev.rank[r.id] && r.rank < prev.rank[r.id]) el.classList.add('climb');
      floatAt(el, (d > 0 ? '+' : '\u2212') + Math.abs(d), d > 0);
    }
    if (d > 0) up = true;
  });
  if (up && !T.showing) FX.sound('ding');
}
function floatAt(el, text, good) {
  const st = document.getElementById('stage'), box = document.getElementById('floats');
  let x = 0, y = 0, n = el;
  while (n && n !== st) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  const f = document.createElement('div');
  f.className = 'float ' + (good ? 'good' : 'bad'); f.textContent = text;
  f.style.left = (x + el.offsetWidth - 120) + 'px'; f.style.top = (y - 10) + 'px';
  box.appendChild(f); setTimeout(() => f.remove(), 2600);
}

/* ----- the game being played ----- */
function gameCard(g, p) {
  const box = document.getElementById('gamecard'); if (!box) return;
  const units = SC.unitsOf(g, p.players), all = SC.playerList(p.players), ins = SC.gamePlayers(g, p.players);
  const nm = id => ((p.players || {})[id] || {}).name || '';
  let h = '<span class="kicker">\u{1F514} Now playing</span><h2 class="festive gname">' + esc(g.name) + '</h2>' + (g.desc ? '<p class="gdesc">' + esc(g.desc) + '</p>' : '') +
    '<p class="gscore">' + esc(scoring(g)) + '</p>';
  const heats = g.kind === 'score' ? [] : g.heats || [];
  if (g.kind === 'score') h += scoreBoard(g, units);
  else if (heats.length) {
    const cur = Math.min(g.heat || 0, heats.length - 1), uname = id => (units.find(u => u.id === id) || {}).name || nm(id);
    h += '<div class="heat now"><span>Heat ' + (cur + 1) + ' of ' + heats.length + ' \u00B7 Up now</span><b>' + (heats[cur].u || []).map(id => esc(uname(id))).join(' <em>vs</em> ') + '</b></div>' +
      (heats[cur + 1] ? '<div class="heat next"><span>Up next</span><b>' + (heats[cur + 1].u || []).map(id => esc(uname(id))).join(' vs ') + '</b></div>' : '');
  }
  if (g.mode === 'team' && units.length) {
    h += '<div class="teams">' + units.map((u, i) => '<div class="tcard" style="--c:' + SC.COLORS[(i * 3) % SC.COLORS.length] + '"><b>' + esc(u.name) + '</b><span>' + u.members.map(id => esc(nm(id))).join(' \u00B7 ') + '</span></div>').join('') + '</div>';
  } else if (!heats.length && g.kind !== 'score') {
    h += '<p class="who">' + (ins.length === all.length ? 'Everyone plays!' : 'Playing:') + '</p><div class="pchips">' + ins.map(x => '<span class="pchip">' + orn(x) + esc(x.name) + '</span>').join('') + '</div>';
  }
  if (box.dataset.h !== h) { box.innerHTML = h; box.dataset.h = h; }
}
/** One-at-a-time games: who's up, the stopwatch, and the standings so far. */
const fmtv = (v, g) => esc(v) + (g.unit ? ' <small>' + esc(g.unit) + '</small>' : '');
function scoreBoard(g, units) {
  const sc = g.sc || {}, pl = SC.placesFromScores(sc, g.dir), cu = units.find(u => u.id === g.cur) || units.find(u => sc[u.id] == null);
  const done = units.filter(u => sc[u.id] != null).sort((a, b) => pl[a.id] - pl[b.id]);
  let h = '<div class="scorelive"><div class="upbox">' + (cu ? '<span>Up now</span><b>' + esc(cu.name) + '</b>' : '<span>Everyone\u2019s had a turn</span><b>Results coming up\u2026</b>') +
    (g.clock ? '<i class="clock' + (g.clock.run ? ' run' : '') + '" id="tvclock">0.0</i>' : '') + '</div>';
  if (done.length) h += '<ol class="sofar">' + done.slice(0, 6).map(u => '<li class="' + (pl[u.id] === 1 ? 'top' : '') + '"><span class="pl">' + ord(pl[u.id]) + '</span><span class="nm">' + esc(u.name) + '</span><b>' + fmtv(sc[u.id], g) + '</b></li>').join('') +
    (done.length > 6 ? '<li class="more">+' + (done.length - 6) + ' more</li>' : '') + '</ol>';
  else h += '<p class="who">' + units.length + ' ' + (g.mode === 'team' ? 'teams' : 'players') + ' to go, one at a time</p>';
  return h + '</div>';
}
function tickTvClock() {
  const el = document.getElementById('tvclock'), p = T && T.party, g = p && p.live && (p.games || {})[p.live];
  if (!el || !g || !g.clock) return;
  el.textContent = ((g.clock.run ? Math.max(0, Date.now() - g.clock.t0) : g.clock.ms || 0) / 1000).toFixed(1);
}
/** A banner when a score lands in a one-at-a-time game: "Ann · 32.4 sec · 1st so far!" */
function scoreNews(p) {
  const g = p.live && (p.games || {})[p.live], was = T.prevSc;
  T.prevSc = g && g.kind === 'score' ? { id: g.id, sc: Object.assign({}, g.sc || {}) } : null;
  if (!g || g.kind !== 'score' || !was || was.id !== g.id) return;
  const sc = g.sc || {}, changed = Object.keys(sc).filter(id => sc[id] !== was.sc[id]);
  if (changed.length !== 1) return;
  const id = changed[0], pl = SC.placesFromScores(sc, g.dir)[id], u = SC.unitsOf(g, p.players).find(x => x.id === id);
  if (!u) return;
  const b = document.getElementById('banner');
  b.className = 'banner good';
  b.innerHTML = (u.team ? '' : orn((p.players || {})[id] || {})) + '<b>' + esc(u.name) + '</b><span class="amt">' + fmtv(sc[id], g) + '</span><span class="why">' + (pl === 1 ? '\u2B50 1st so far!' : ord(pl) + ' so far') + '</span>';
  void b.offsetWidth; b.classList.add('show');
  FX.sound(pl === 1 ? 'bells' : 'ding');
  if (pl === 1) FX.confetti(960, 260, 70);
  clearTimeout(T.bannerTimer); T.bannerTimer = setTimeout(() => b.classList.remove('show'), 5000);
}
function scoring(g) {
  const pts = (g.pts || SC.DEFAULT_PTS), pl = pts.slice(0, 3).map((n, i) => ['1st', '2nd', '3rd'][i] + ' ' + n).join(' \u00B7 ');
  if (g.kind === 'winner') return 'Winner gets ' + (g.winPts == null ? 5 : g.winPts) + ' points';
  if (g.kind === 'score' && g.use === 'add') return 'Every point counts';
  if (g.kind === 'score') return (g.dir === 'low' ? 'Fastest / lowest wins' : 'Highest score wins') + ' \u00B7 ' + pl;
  return 'Points: ' + pl;
}
function upNext(gs, p) {
  const box = document.getElementById('upnext'); if (!box) return;
  const left = gs.filter(g => g.status !== 'done' && g.status !== 'skip'), done = gs.filter(g => g.status === 'done').length;
  const n = left[0];
  const h = (n ? '<span class="kicker">\u{1F381} Up next</span><h2 class="festive gname sm">' + esc(n.name) + '</h2>' + (n.desc ? '<p class="gdesc">' + esc(n.desc) + '</p>' : '') + '<p class="gscore">' + esc(scoring(n)) + '</p>'
    : gs.length ? '<span class="kicker">\u2B50 That\u2019s all the games</span><h2 class="festive gname sm">Who will win?</h2>' : '<span class="kicker">\u{1F384} Welcome</span><h2 class="festive gname sm">Let the games begin!</h2>') +
    (gs.length ? '<p class="progress">' + done + ' of ' + gs.filter(g => g.status !== 'skip').length + ' games played</p>' : '');
  if (box.dataset.h !== h) { box.innerHTML = h; box.dataset.h = h; }
}
function lineup(gs, p) {
  const box = document.getElementById('lineup');
  const h = gs.filter(g => g.status !== 'skip').map(g => '<span class="lchip ' + (g.status || 'todo') + '">' + (g.status === 'done' ? '\u2713 ' : g.status === 'live' ? '\u25B6 ' : '') + esc(g.name) + '</span>').join('');
  if (box.dataset.h !== h) { box.innerHTML = h; box.dataset.h = h; }
}

/* ----- sleigh race: everyone's sleigh flying to the North Pole ----- */
function race(rows, o) {
  const box = document.getElementById('race'); if (!box) return;
  if (!box.dataset.built || box.dataset.n !== String(rows.length)) {
    box.dataset.built = 1; box.dataset.n = rows.length;
    box.innerHTML = '<div class="pole" aria-hidden="true"><i></i><span>North<br>Pole</span></div><div class="lanes" style="--n:' + Math.max(rows.length, 1) + '">' +
      SC.playerList(T.party.players).map(p => '<div class="lane"><div class="sleigh" data-id="' + p.id + '"><span class="deer">\u{1F98C}</span><span class="sl">\u{1F6F7}</span>' + orn(p) + '<b>' + esc(p.name) + '</b><i class="tot"></i></div></div>').join('') + '</div>';
  }
  const max = Math.max(1, ...rows.map(r => r.total)), lead = rows.length && rows[0].total > 0 ? rows[0].total : null;
  rows.forEach(r => {
    const el = box.querySelector('.sleigh[data-id="' + r.id + '"]'); if (!el) return;
    el.style.setProperty('--p', Math.max(0, r.total) / max);
    el.querySelector('.tot').textContent = r.total;
    el.classList.toggle('lead', lead !== null && r.total === lead);
  });
}

/* ----- results, bonuses and the finale ----- */
function shows(p, rows) {
  const tv = p.tv || {}, sh = tv.show;
  // don't replay something that was shown before this screen opened
  if (T.firstShow) { T.firstShow = false; T.seenShow = sh && sh.t && Date.now() - sh.t > 20000 ? sh.t : null; }
  if (sh && sh.t && sh.t !== T.seenShow) {
    if (sh.type === 'result') {
      const e = T.entries.find(x => x.id === 'r_' + sh.gameId), g = (p.games || {})[sh.gameId];
      if (e && g) { T.seenShow = sh.t; showResult(g, e, p); }
    } else if (sh.type === 'bonus') { T.seenShow = sh.t; showBonus(sh, p); }
  }
  const fin = tv.finale == null ? -1 : tv.finale;
  if (fin !== T.finaleStep) { T.finaleStep = fin; finale(fin, rows); }
}
function showResult(g, e, p) {
  const ov = document.getElementById('ov'), units = e.units || SC.unitsOf(g, p.players), pl = SC.resultPlaces(g, e.raw), up = SC.unitPoints(g, e.raw);
  const nm = id => ((p.players || {})[id] || {}).name || '';
  const list = units.filter(u => up[u.id]).sort((a, b) => (up[b.id] - up[a.id]) || ((pl && pl[a.id]) || 99) - ((pl && pl[b.id]) || 99));
  const best = list.length ? up[list[0].id] : 0, winners = list.filter(u => up[u.id] === best);
  const who = u => u.team || g.mode === 'team' ? esc(u.name) + '<small>' + u.members.map(id => esc(nm(id))).join(' \u00B7 ') + '</small>' : orn((p.players || {})[u.id] || {}) + esc(u.name);
  clearTimeout(T.showTimer);
  T.showing = 'result';
  ov.innerHTML = '<div class="ov result"><div class="gift"><i class="lid"></i><i class="box"></i><i class="rib"></i></div><div class="reveal">' +
    '<span class="kicker">' + esc(g.name) + '</span><h2 class="festive win">' + (winners.length ? winners.map(u => '<span class="wn">' + who(u) + '</span>').join('') : 'No points this time') + '</h2>' +
    (winners.length ? '<p class="wins">' + (winners.length > 1 ? 'tie for the win!' : 'wins!') + '</p>' : '') +
    '<ol class="rlist">' + list.slice(0, 8).map(u => '<li><span class="pl">' + (pl && pl[u.id] ? ord(pl[u.id]) : '\u2605') + '</span><span class="who">' + who(u) + '</span><b>+' + up[u.id] + '</b></li>').join('') + '</ol></div></div>';
  FX.sound('drumroll');
  setTimeout(() => { const o = ov.querySelector('.ov'); if (o) o.classList.add('open'); FX.confetti(960, 420, 160); FX.sound('bells'); }, 1500);
  T.showTimer = setTimeout(() => { const o = ov.querySelector('.ov'); if (o) o.classList.add('out'); setTimeout(() => { if (T.showing === 'result') { ov.innerHTML = ''; T.showing = null; } }, 700); }, 12500);
}
const ord = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
function showBonus(sh, p) {
  const b = document.getElementById('banner'), pl = (p.players || {})[sh.pid] || {}, good = sh.n > 0;
  b.className = 'banner ' + (good ? 'good' : 'bad');
  b.innerHTML = orn(pl) + '<b>' + esc(pl.name || '') + '</b><span class="amt">' + (good ? '+' : '\u2212') + Math.abs(sh.n) + '</span>' + (sh.note ? '<span class="why">' + esc(sh.note) + '</span>' : '');
  void b.offsetWidth; b.classList.add('show');
  FX.sound(good ? 'bells' : 'womp');
  clearTimeout(T.bannerTimer); T.bannerTimer = setTimeout(() => b.classList.remove('show'), 6000);
}
/** The finale: step 0 drumroll, 1 shows 3rd place, 2 adds 2nd, 3 adds the winner with the sleigh and fireworks. */
function finale(step, rows) {
  const ov = document.getElementById('ov');
  if (step < 0) { if (T.showing === 'finale') { ov.innerHTML = ''; T.showing = null; } return; }
  clearTimeout(T.showTimer);
  T.showing = 'finale';
  // the top three places, ties together (two tied for 1st means the next place shown is 3rd)
  const groups = [];
  rows.forEach(r => { const g = groups.find(x => x.rank === r.rank); if (g) g.rows.push(r); else if (groups.length < 3) groups.push({ rank: r.rank, rows: [r] }); });
  const spot = (i, cls) => {
    const g = groups[i], shown = step >= 3 - i;
    const many = g && g.rows.length > 1, list = g ? g.rows.slice(0, 4) : [];
    return '<div class="pod ' + cls + (shown ? ' shown' : '') + '"><div class="pod-who' + (many ? ' many' : '') + '">' + (g && shown ? list.map(r => '<span>' + orn(r, i === 0 ? HAT : '') + '<b>' + esc(r.name) + '</b><em>' + r.total + ' pts</em></span>').join('') +
      (g.rows.length > 4 ? '<span class="more">+' + (g.rows.length - 4) + ' more</span>' : '') : '<span class="q">?</span>') +
      '</div><div class="pod-step"><b>' + (g ? ord(g.rank) : '') + '</b></div></div>';
  };
  let o = ov.querySelector('.ov.fin');
  if (!o) { ov.innerHTML = '<div class="ov fin"><h2 class="festive fin-h"></h2><div class="podium"></div><div class="sleighfly" aria-hidden="true"></div></div>'; o = ov.querySelector('.ov.fin'); }
  o.querySelector('.fin-h').textContent = step === 0 ? 'And the winners are\u2026' : step < 3 ? 'And the winners are\u2026' : '\u{1F389} Merry Christmas, champions! \u{1F389}';
  o.querySelector('.podium').innerHTML = spot(1, 'second') + spot(0, 'first') + spot(2, 'third');
  if (step === 0) FX.sound('drumroll');
  if (step === 1 || step === 2) { FX.sound('ding'); FX.confetti(step === 1 ? 1380 : 540, 520, 90); }
  if (step === 3) {
    const w = groups[0] ? groups[0].rows.map(r => r.name).join(' & ') : '';
    o.querySelector('.sleighfly').innerHTML = '<div class="fly"><span>\u{1F98C}\u{1F98C}\u{1F6F7}\u{1F385}</span><div class="flag">' + esc(w) + (groups[0] && groups[0].rows.length > 1 ? ' win!' : ' wins!') + '</div></div>';
    FX.sound('fanfare'); setTimeout(() => FX.sound('bells'), 1600);
    FX.confetti(960, 400, 220); FX.fireworksShow(8);
  }
}
