// The scorekeeper screens (phones and the laptop). The party's home shows what's being played or up next, with
// tiles for Players, Games, Leaderboard and TV & share; each opens its own page (#/p/CODE/players and so on),
// so the phone's back button works. A new party is walked through three setup steps.
// Every change goes straight to the shared party, so all scorekeepers and the TV see it.
import { esc, toast, qrSvg, copyText, shareLink, tvLink, keeperLink, keepAwake, rememberParty } from './util.js';
import * as SC from './score.js';

let C, FB, root, clockTimer;

export async function start(el, fb, code, sub) {
  FB = fb; root = el;
  C = { code: code, party: undefined, entries: [], sub: sub || [], prev: null, draft: {}, tie: false, scval: {},
    keeper: await fb.isKeeper(code), key: '', open: null, gform: null, sync: {}, later: false, pdown: false, teamN: 2,
    setup: sessionStorage.getItem('xg_setup_' + code) === '1' };
  if (C.keeper) C.key = await fb.getKey(code);
  document.body.className = 'ctl';
  keepAwake();
  root.innerHTML = '<p class="loading">Loading the party\u2026</p>';
  const offP = fb.watchParty(code, (p, sync) => {
    C.party = p; C.sync = sync;
    if (p) rememberParty(code, p.title);
    ask();
  }, err => { root.innerHTML = '<main class="home"><h1>Couldn\u2019t load the party</h1><p>' + esc(err.message) + '</p></main>'; });
  const offE = fb.watchEntries(code, list => { C.entries = list; ask(); });
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', onKey);
  root.addEventListener('focusout', onFocusOut);
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('pointerup', onUp, true);
  document.addEventListener('pointercancel', onUp, true);
  window.addEventListener('online', ask); window.addEventListener('offline', ask);
  clockTimer = setInterval(tickClock, 100);
  return () => {
    offP(); offE(); clearInterval(clockTimer);
    root.removeEventListener('click', onClick); root.removeEventListener('input', onInput);
    root.removeEventListener('keydown', onKey); root.removeEventListener('focusout', onFocusOut);
    document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('pointerup', onUp, true); document.removeEventListener('pointercancel', onUp, true);
    window.removeEventListener('online', ask); window.removeEventListener('offline', ask);
  };
}
/** Moving between the party's pages (the address changed). */
export function nav(sub) {
  C.prev = C.sub; C.sub = sub || [];
  const pg = C.sub[0];
  if (pg === 'newgame' && !(C.gform && !C.gform.id)) C.gform = newForm();
  else if (pg === 'editgame') { if (!C.gform || C.gform.id !== C.sub[1]) C.gform = formFor(C.sub[1]); }
  else C.gform = null;
  C.open = null; C.tie = false;
  render(); window.scrollTo(0, 0);
}
const go = path => { location.hash = '#/p/' + C.code + (path ? '/' + path : ''); };
/** Back: to the page you came from (as the phone's back button would), or the party's home if you opened this page directly. */
function back() { if (C.prev) history.back(); else go(''); }

/* ----- redrawing without losing taps or typing -----
   Changes from other scorekeepers arrive at any moment. Redrawing while you're typing would lose your place, and
   redrawing between finger down and finger up would lose the tap, so those wait until you're done. The players
   list is the exception: it refreshes on its own while you keep typing names. */
const typing = () => { const a = document.activeElement; return a && root.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(button|checkbox|radio)$/.test(a.type))); };
const typingName = () => document.activeElement && document.activeElement.id === 'pname';
function ask() {
  if (C.pdown) { C.later = true; return; }
  if (typing()) { if (typingName()) refreshPlayers(); else C.later = true; return; }
  render();
}
function onDown() { C.pdown = true; }
function onUp() { C.pdown = false; setTimeout(settle, 0); }
function onFocusOut() { setTimeout(settle, 0); }
function settle() {
  if (!C.later || C.pdown) return;
  if (!typing()) render(); else if (typingName()) { C.later = false; refreshPlayers(); }
}

/* ----- shortcuts to the party ----- */
const P = () => C.party;
const players = () => SC.playerList(P().players);
const games = () => SC.gameList(P().games);
const game = id => (P().games || {})[id];
const pname = id => ((P().players || {})[id] || {}).name || '?';
const save = changes => FB.patch(C.code, changes).catch(e => toast('Couldn\u2019t save: ' + (e.code || e.message), true));
const resultOf = gid => C.entries.find(e => e.id === 'r_' + gid);
const bauble = p => '<span class="bauble" style="--c:' + esc(p.color || '#c33') + '">' + esc(p.emoji || '') + '</span>';
const fmt = (v, g) => v + (g.unit ? ' ' + g.unit : '');
const kindLabel = g => g.kind === 'winner' ? 'Winner gets ' + (g.winPts == null ? 5 : g.winPts) :
  g.kind === 'score' ? 'One at a time \u00B7 ' + (g.use === 'add' ? 'scores added as points' : (g.dir === 'low' ? 'lowest' : 'highest') + ' wins \u00B7 ' + (g.pts || SC.DEFAULT_PTS).join('/')) :
  'Placings \u00B7 ' + (g.pts || SC.DEFAULT_PTS).join('/');
const ord = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');

const TITLES = { players: 'Players', games: 'Games', newgame: 'Add a game', editgame: 'Edit game', board: 'Leaderboard', tv: 'TV & share', game: 'Game' };
function render() {
  C.later = false;
  const p = P();
  if (p === undefined) return;
  if (p === null) { root.innerHTML = '<main class="home"><h1>No party with code ' + esc(C.code) + '</h1><p>Check the code, or start a new party.</p><a class="btn" href="#">Home</a></main>'; return; }
  if (!C.keeper) {
    root.innerHTML = '<main class="home"><h1 class="festive">' + esc(p.title) + '</h1><p>You\u2019re not a scorekeeper for this party yet. To keep score, scan the scorekeeper QR code on the phone of someone who is (TV & share).</p>' +
      '<a class="btn primary" href="#/tv/' + esc(C.code) + '">Show the TV screen here</a><a class="btn" href="#">Home</a></main>';
    return;
  }
  const y = window.scrollY, pg = C.sub[0] || '';
  const offline = !navigator.onLine || (C.sync.cache && C.sync.pending);
  const sync = '<span class="sync ' + (offline ? 'off' : C.sync.pending ? 'busy' : 'ok') + '">' + (offline ? 'Offline: saved here, sends when back' : C.sync.pending ? 'Saving\u2026' : 'Synced') + '</span>';
  const head = pg
    ? '<header class="bar"><button class="backbtn" data-a="back">\u2039 Back</button><div class="bar-t"><b>' + esc(pg === 'game' && game(C.sub[1]) ? game(C.sub[1]).name : TITLES[pg] || '') + '</b></div>' + sync + '</header>'
    : '<header class="bar"><a href="#" class="home-link" aria-label="All parties">\u{1F384}</a><div class="bar-t"><b>' + esc(p.title) + '</b><small>Party code ' + esc(C.code) + '</small></div>' + sync + '</header>';
  const body = { '': homeHtml, players: playersHtml, games: gamesHtml, newgame: gameFormHtml, editgame: gameFormHtml, board: boardHtml, tv: tvHtml, game: gamePageHtml }[pg] || homeHtml;
  root.innerHTML = head + '<main class="pane">' + body() + '</main>';
  window.scrollTo(0, y);
  tickClock();
}

/* ================= the party's home ================= */
function homeHtml() {
  const ps = players(), gs = games(), live = P().live && game(P().live), next = gs.filter(x => x.status !== 'done' && x.status !== 'skip' && x.status !== 'live');
  const rows = SC.standings(P().players, C.entries), done = gs.filter(g => g.status === 'done').length;
  let h = '';
  if (ps.length < 2 || !gs.length) {
    const step = (n, done, path, title, sub) => '<button class="step' + (done ? ' done' : '') + '" data-a="setupgo" data-v="' + path + '"><i>' + (done ? '\u2713' : n) + '</i><span><b>' + title + '</b><small>' + sub + '</small></span><em>\u203A</em></button>';
    h += '<section class="card setupcard"><h2>Set up the party</h2><p class="muted small">Three quick steps. You can change anything later.</p>' +
      step(1, ps.length >= 2, 'players', 'Add the players', ps.length ? ps.length + ' so far' : 'Type names, one after another') +
      step(2, gs.length > 0, 'games', 'Add the games', gs.length ? gs.length + ' so far' : 'Add more during the party too') +
      step(3, false, 'tv', 'Put it on the TV', 'Casting tips and the TV link') + '</section>';
  }
  if (live) {
    h += '<section class="card hero-game live"><span class="kicker">\u25B6 Playing now</span><h2>' + esc(live.name) + '</h2><p class="muted">' + esc(kindLabel(live)) + '</p>' +
      '<button class="btn primary big" data-a="go" data-v="game/' + live.id + '">' + (live.kind === 'score' ? 'Enter scores \u203A' : 'Enter results \u203A') + '</button></section>';
  } else if (next.length) {
    const g0 = next[0];
    h += '<section class="card hero-game"><span class="kicker">Up next</span><h2>' + esc(g0.name) + '</h2>' + (g0.desc ? '<p>' + esc(g0.desc) + '</p>' : '') +
      '<p class="muted">' + esc(kindLabel(g0)) + (g0.mode === 'team' ? ' \u00B7 Teams' : '') + '</p>' +
      '<button class="btn primary big" data-a="startgame" data-id="' + g0.id + '">Start ' + esc(g0.name) + '</button>' +
      (next.length > 1 ? '<button class="link" data-a="go" data-v="games">Play a different game</button>' : '') + '</section>';
  } else if (gs.length) {
    h += '<section class="card hero-game"><span class="kicker">\u{1F389} All games played</span><h2>Time for the finale?</h2><p class="muted">Reveal 3rd, 2nd and the winner on the TV, or add another game.</p>' +
      '<button class="btn primary big" data-a="go" data-v="tv">Go to the finale</button><button class="btn" data-a="go" data-v="newgame">+ Add a game</button></section>';
  }
  const lead = rows.length && rows[0].total > 0 ? rows.filter(r => r.rank === 1).map(r => r.name).join(' & ') : '';
  const tile = (path, ic, title, sub) => '<button class="tile" data-a="go" data-v="' + path + '"><span class="tic" aria-hidden="true">' + ic + '</span><b>' + title + '</b><small>' + sub + '</small></button>';
  h += '<div class="tiles">' +
    tile('players', '\u{1F465}', 'Players', ps.length + (ps.length === 1 ? ' player' : ' players')) +
    tile('games', '\u{1F3B2}', 'Games', gs.length ? done + ' of ' + gs.filter(g => g.status !== 'skip').length + ' played' : 'None yet') +
    tile('board', '\u{1F3C6}', 'Leaderboard', lead ? esc(lead) + ' leads' : 'Bonuses, history') +
    tile('tv', '\u{1F4FA}', 'TV & share', 'Finale, scorekeepers') + '</div>';
  return h;
}
/** The step banner and Next button on setup pages. */
function setupBar(n, nextPath, nextLabel) {
  if (!C.setup) return '';
  return '<section class="card setupnext"><span class="kicker">Setup \u00B7 step ' + n + ' of 3</span>' +
    (nextPath ? '<button class="btn primary big" data-a="setupgo" data-v="' + nextPath + '">' + nextLabel + ' \u203A</button>' : '<button class="btn primary big" data-a="setupdone">Done: go to the party \u203A</button>') +
    '<button class="link" data-a="setupdone">Skip setup</button></section>';
}

/* ================= Players ================= */
function playersHtml() {
  return '<section class="card"><label for="pname" class="first">Add a player</label>' +
    '<div class="inline"><input id="pname" type="text" maxlength="30" placeholder="Name, then Enter" autocomplete="off" autocapitalize="words" enterkeyhint="next" aria-label="Player name"><button class="btn primary" data-a="addplayer">Add</button></div>' +
    '<p class="muted small">Add several at once with commas: Ann, Bob, Cat</p></section>' +
    '<div id="plist">' + playerListHtml() + '</div>' + setupBar(1, 'games', 'Next: add the games');
}
function playerListHtml() {
  const ps = players();
  let h = '<h3 class="listhead">' + (ps.length ? ps.length + (ps.length === 1 ? ' player' : ' players') : 'No players yet') + '</h3>';
  ps.slice().reverse().forEach(p => { // newest at the top, so you can see each name land as you add it
    const open = C.open === 'p_' + p.id;
    h += '<section class="card prow' + (open ? ' open' : '') + '"><button class="prow-h" data-a="openp" data-id="' + p.id + '">' + bauble(p) + '<b>' + esc(p.name) + '</b><span class="muted">' + (open ? 'Close' : 'Edit') + '</span></button>';
    if (open) {
      h += '<div class="inline"><input type="text" maxlength="30" id="rn_' + p.id + '" value="' + esc(p.name) + '" aria-label="Name"><button class="btn sm" data-a="rename" data-id="' + p.id + '">Rename</button></div>' +
        '<div class="swatch-row">' + SC.EMOJIS.map(e => '<button class="emo' + (p.emoji === e ? ' on' : '') + '" data-a="emoji" data-id="' + p.id + '" data-v="' + e + '">' + e + '</button>').join('') + '</div>' +
        '<div class="swatch-row">' + SC.COLORS.map(c => '<button class="col' + (p.color === c ? ' on' : '') + '" style="background:' + c + '" data-a="color" data-id="' + p.id + '" data-v="' + c + '" aria-label="Colour ' + c + '"></button>').join('') + '</div>' +
        '<div class="inline"><select id="mg_' + p.id + '" aria-label="Merge into"><option value="">Merge into\u2026 (added twice)</option>' + ps.filter(x => x.id !== p.id).map(x => '<option value="' + x.id + '">' + esc(x.name) + '</option>').join('') + '</select>' +
        '<button class="btn sm" data-a="merge" data-id="' + p.id + '">Merge</button></div>' +
        '<button class="link danger" data-a="removeplayer" data-id="' + p.id + '">Remove ' + esc(p.name) + '</button>';
    }
    h += '</section>';
  });
  return h;
}
function refreshPlayers() { const b = root.querySelector('#plist'); if (b) b.innerHTML = playerListHtml(); }

/* ================= Games ================= */
function gamesHtml() {
  const gs = games();
  let h = '<button class="btn primary" data-a="go" data-v="newgame">+ Add a game</button>' +
    '<p class="muted small">In the order you plan to play them. Reorder, skip or add more any time, even mid-party.</p>';
  gs.forEach((g, i) => {
    const st = g.status || 'todo';
    h += '<section class="card gitem ' + st + '"><div class="gi-top"><span class="num">' + (i + 1) + '</span><div class="gi-t"><b>' + esc(g.name) + '</b><small class="muted">' + esc(kindLabel(g)) + (g.mode === 'team' ? ' \u00B7 Teams' : '') + '</small></div>' +
      '<span class="status">' + ({ todo: 'Not played', live: '\u25B6 Playing', done: '\u2713 Done', skip: 'Skipped' }[st]) + '</span></div>' +
      '<div class="inline">' +
      (st === 'todo' ? '<button class="btn sm primary" data-a="startgame" data-id="' + g.id + '">Start</button>' : '') +
      (st === 'live' ? '<button class="btn sm primary" data-a="go" data-v="game/' + g.id + '">Open</button>' : '') +
      (st === 'done' ? '<button class="btn sm" data-a="go" data-v="game/' + g.id + '">Results</button>' : '') +
      '<button class="btn sm" data-a="go" data-v="editgame/' + g.id + '">Edit</button>' +
      (st === 'todo' ? '<button class="btn sm" data-a="skip" data-id="' + g.id + '">Skip</button>' : st === 'skip' ? '<button class="btn sm" data-a="unskip" data-id="' + g.id + '">Bring back</button>' : '') +
      '<span class="grow"></span><button class="btn sm icon" data-a="move" data-id="' + g.id + '" data-v="-1" aria-label="Move up"' + (i ? '' : ' disabled') + '>\u25B2</button>' +
      '<button class="btn sm icon" data-a="move" data-id="' + g.id + '" data-v="1" aria-label="Move down"' + (i < gs.length - 1 ? '' : ' disabled') + '>\u25BC</button></div></section>';
  });
  if (!gs.length) h += '<section class="card"><p class="muted">No games yet. Add the ones you know about; you can add the rest as they come up.</p></section>';
  return h + setupBar(2, 'tv', 'Next: put it on the TV');
}
const newForm = () => ({ name: '', desc: '', kind: 'place', mode: 'solo', pts: SC.DEFAULT_PTS.join(', '), winPts: 5, dir: 'high', use: 'place', unit: '' });
function formFor(id) {
  const g = game(id); if (!g) return newForm();
  return { id: id, name: g.name, desc: g.desc || '', kind: g.kind || 'place', mode: g.mode || 'solo', pts: (g.pts || SC.DEFAULT_PTS).join(', '), winPts: g.winPts == null ? 5 : g.winPts, dir: g.dir || 'high', use: g.use || 'place', unit: g.unit || '' };
}
function gameFormHtml() {
  if (C.sub[0] === 'editgame' && !game(C.sub[1])) return '<section class="card"><p>This game was deleted.</p></section>';
  const f = C.gform || (C.gform = newForm()), seg = (field, opts) => '<div class="seg">' + opts.map(o => '<button class="' + (f[field] === o[0] ? 'on' : '') + '" data-a="gf" data-f="' + field + '" data-v="' + o[0] + '">' + o[1] + '</button>').join('') + '</div>';
  const hint = { place: 'Everyone plays at once; tap who finished 1st, 2nd, 3rd\u2026', winner: 'Just pick the winner (or winners).', score: 'Players go one at a time: enter each one\u2019s time, score or count as they finish. There\u2019s a stopwatch too.' }[f.kind];
  let h = '<section class="card"><label for="gname" class="first">Name</label><input id="gname" type="text" maxlength="60" data-f="gname" value="' + esc(f.name) + '" placeholder="Candy Cane Hunt">' +
    '<label for="gdesc">How to play (optional, shown on the TV)</label><textarea id="gdesc" rows="2" maxlength="240" data-f="gdesc" placeholder="Find the most candy canes in 60 seconds">' + esc(f.desc) + '</textarea>' +
    '<label>How it\u2019s scored</label>' + seg('kind', [['place', 'Placings'], ['winner', 'Winner only'], ['score', 'Times or scores']]) + '<p class="muted small">' + hint + '</p>' +
    '<label>Played as</label>' + seg('mode', [['solo', 'Individuals'], ['team', 'Teams']]);
  if (f.kind === 'winner') h += '<label for="gwin">Points for the winner</label><input id="gwin" type="number" inputmode="numeric" data-f="gwin" value="' + esc(f.winPts) + '">';
  if (f.kind === 'score') h += '<label>Who wins</label>' + seg('dir', [['low', 'Lowest (fastest time)'], ['high', 'Highest (most)']]) +
    '<label for="gunit">Measured in (optional)</label><input id="gunit" type="text" maxlength="14" data-f="gunit" value="' + esc(f.unit) + '" placeholder="' + (f.dir === 'low' ? 'sec' : 'candy canes') + '">' +
    '<label>Points from the results</label>' + seg('use', [['place', 'By placing'], ['add', 'Add the number itself']]);
  if (f.kind === 'place' || (f.kind === 'score' && f.use !== 'add')) h += '<label for="gpts">Points for 1st, 2nd, 3rd\u2026</label><input id="gpts" type="text" inputmode="numeric" data-f="gpts" value="' + esc(f.pts) + '" placeholder="5, 3, 1">' +
    '<p class="muted small">Separate with commas. Everyone after the last one gets 0.</p>';
  h += '<button class="btn primary big" data-a="savegame">' + (f.id ? 'Save' : 'Add game') + '</button>' +
    (f.id ? '<button class="link danger" data-a="deletegame">Delete this game</button>' : '') + '</section>';
  return h;
}

/* ================= a game: who's in, teams, heats, results ================= */
function gamePageHtml() {
  const g = game(C.sub[1]);
  if (!g || g.gone) return '<section class="card"><p>This game was deleted.</p></section>';
  const live = P().live === g.id, done = g.status === 'done', all = players(), ins = SC.gamePlayers(g, P().players), units = SC.unitsOf(g, P().players);
  let h = '<section class="card game"><div class="gtop"><span class="kicker">' + (live ? '\u25B6 Playing now' : done ? '\u2713 Played' : 'Not started') + '</span>' +
    '<button class="link" data-a="go" data-v="editgame/' + g.id + '">Edit game</button></div><h2>' + esc(g.name) + '</h2>' +
    (g.desc ? '<p>' + esc(g.desc) + '</p>' : '') + '<p class="muted">' + esc(kindLabel(g)) + (g.mode === 'team' ? ' \u00B7 Teams' : '') + '</p>' +
    (!live && !done ? '<button class="btn primary" data-a="startgame" data-id="' + g.id + '">Start this game</button>' : '') + '</section>';

  const everyone = !Array.isArray(g.in) || !g.in.length;
  h += '<details class="card"' + (C.open === 'who' ? ' open' : '') + ' data-open="who"><summary><h3>Who\u2019s playing</h3><span class="muted">' + (everyone ? 'Everyone (' + all.length + ')' : ins.length + ' of ' + all.length) + '</span></summary>' +
    '<div class="chips">' + all.map(p => '<button class="chip' + (ins.indexOf(p) !== -1 ? ' on' : '') + '" data-a="toggleplayer" data-id="' + p.id + '">' + bauble(p) + esc(p.name) + '</button>').join('') + '</div>' +
    (everyone ? '' : '<button class="link" data-a="everyone">Everyone plays</button>') + '</details>';

  if (g.mode === 'team') {
    const teams = g.teams || [], inTeam = {};
    teams.forEach((t, i) => (t.members || []).forEach(id => { inTeam[id] = i; }));
    const loose = ins.filter(p => inTeam[p.id] === undefined);
    h += '<section class="card"><h3>Teams</h3><div class="inline"><span class="muted">Random:</span>' + [2, 3, 4, 5, 6].map(n =>
      '<button class="btn sm' + (C.teamN === n ? ' on' : '') + '" data-a="randteams" data-v="' + n + '">' + n + '</button>').join('') + '</div>' +
      (teams.length ? '<p class="muted small">Tap a name to move them to the next team. Tap a team name to rename it.</p>' : '<p class="muted small">Pick how many teams for random teams, then move people around if you need to.</p>') +
      teams.map((t, i) => '<div class="team"><button class="team-n" data-a="renameteam" data-v="' + i + '">' + esc(t.name) + ' \u270E</button><div class="chips">' +
        (t.members || []).filter(id => ins.some(p => p.id === id)).map(id => '<button class="chip on" data-a="moveplayer" data-id="' + id + '">' + esc(pname(id)) + '</button>').join('') + '</div></div>').join('') +
      (teams.length && loose.length ? '<div class="team loose"><span class="team-n">Not on a team</span><div class="chips">' + loose.map(p => '<button class="chip" data-a="moveplayer" data-id="' + p.id + '">' + esc(p.name) + '</button>').join('') + '</div></div>' : '') +
      (teams.length ? '<button class="link" data-a="addteam">+ Add a team</button>' : '') + '</section>';
  }

  if (g.kind !== 'score') { // one-at-a-time games already go person by person
    const heats = g.heats || [];
    h += '<details class="card"' + (C.open === 'heats' || heats.length ? ' open' : '') + ' data-open="heats"><summary><h3>Heats</h3><span class="muted">' + (heats.length ? heats.length + ' heats' : 'Optional: a few at a time') + '</span></summary>';
    if (heats.length) {
      const cur = Math.min(g.heat || 0, heats.length - 1), nm = id => (units.find(u => u.id === id) || {}).name || pname(id);
      h += '<ol class="heats">' + heats.map((x, i) => '<li class="' + (i === cur ? 'on' : i < cur ? 'past' : '') + '"><b>Heat ' + (i + 1) + '</b> ' + (x.u || []).map(id => esc(nm(id))).join(' vs ') + '</li>').join('') + '</ol>' +
        '<div class="inline"><button class="btn sm" data-a="heat" data-v="-1"' + (cur ? '' : ' disabled') + '>\u2039 Back</button><button class="btn sm primary" data-a="heat" data-v="1"' + (cur < heats.length - 1 ? '' : ' disabled') + '>Next heat \u203A</button>' +
        '<button class="link" data-a="clearheats">Clear heats</button></div>';
    } else {
      h += '<p class="muted small">For games played a few ' + (g.mode === 'team' ? 'teams' : 'people') + ' at a time. The TV shows who\u2019s up and who\u2019s next.</p><div class="inline">' +
        [2, 3, 4].map(n => '<button class="btn sm" data-a="makeheats" data-v="' + n + '">' + n + ' at a time</button>').join('') + '</div>';
    }
    h += '</details>';
  }

  h += g.kind === 'score' ? scoreHtml(g, units) : resultsHtml(g, units);
  if (live) h += '<button class="link" data-a="stopgame" data-id="' + g.id + '">Stop this game (back to the lineup, nothing saved)</button>';
  return h;
}

function draftOf(g) {
  if (!C.draft[g.id]) { const r = resultOf(g.id); C.draft[g.id] = r && r.raw ? JSON.parse(JSON.stringify(r.raw)) : {}; }
  return C.draft[g.id];
}
function previewHtml(g, d, units) {
  const aw = SC.awardsFor(g, d, units), ids = Object.keys(aw).sort((a, b) => aw[b] - aw[a]);
  return ids.length ? 'Points: ' + ids.map(id => esc(pname(id)) + ' <b>+' + aw[id] + '</b>').join(', ') : 'No points yet.';
}
function unitLabel(u) {
  if (u.team) return '<span class="ul"><b>' + esc(u.name) + '</b><small>' + u.members.map(id => esc(pname(id))).join(', ') + '</small></span>';
  const p = P().players[u.id] || {};
  return '<span class="ul">' + bauble(p) + '<b>' + esc(u.name) + '</b></span>';
}
/** Placings and winner-only games: everyone at once, entered when it's over. */
function resultsHtml(g, units) {
  const d = draftOf(g), done = g.status === 'done';
  if (!units.length) return '<section class="card"><h3>Results</h3><p class="muted">' + (g.mode === 'team' ? 'Make the teams first.' : 'Pick who\u2019s playing first.') + '</p></section>';
  let h = '<section class="card results"><h3>Results</h3>';
  if (g.kind === 'winner') {
    const w = d.winners || [];
    h += '<p class="muted small">Tap the winner' + (g.mode === 'team' ? ' (team)' : '') + '. Tap more than one for a tie.</p><div class="pick">' +
      units.map(u => '<button class="pickb' + (w.indexOf(u.id) !== -1 ? ' on' : '') + '" data-a="win" data-id="' + u.id + '">' + (w.indexOf(u.id) !== -1 ? '<i class="place">\u{1F451}</i>' : '') + unitLabel(u) + '</button>').join('') + '</div>';
  } else {
    const pl = d.places || {};
    h += '<p class="muted small">Tap in the order they finished: 1st, then 2nd\u2026 Tap again to take a place back.</p>' +
      '<button class="btn sm tie' + (C.tie ? ' on' : '') + '" data-a="tie">' + (C.tie ? 'Tie: next tap shares the last place' : 'Tie with the last one') + '</button><div class="pick">' +
      units.map(u => '<button class="pickb' + (pl[u.id] ? ' on' : '') + '" data-a="place" data-id="' + u.id + '">' + (pl[u.id] ? '<i class="place">' + ord(pl[u.id]) + '</i>' : '') + unitLabel(u) + '</button>').join('') + '</div>';
  }
  h += '<p class="preview">' + previewHtml(g, d, units) + '</p>' +
    '<button class="btn primary big" data-a="saveresult" data-id="' + g.id + '">' + (done ? 'Update results' : 'Save results and show on TV') + '</button>' +
    (done ? '<button class="link danger" data-a="clearresult" data-id="' + g.id + '">Remove these results</button>' : '') +
    (Object.keys(d).length ? '<button class="link" data-a="cleardraft" data-id="' + g.id + '">Start the results over</button>' : '') + '</section>';
  return h;
}

/* ----- times and scores, one at a time -----
   The scores so far (game.sc) and who's up (game.cur) are saved in the party as you go, so every scorekeeper
   and the TV see each one land. The stopwatch (game.clock) is shared too, and ticks on the TV. */
const curUnit = (g, units) => { const sc = g.sc || {}; return units.find(u => u.id === g.cur) || units.find(u => sc[u.id] == null) || null; };
function clockMs(c) { return !c ? 0 : c.run ? Math.max(0, Date.now() - c.t0) : (c.ms || 0); }
const secs = ms => (ms / 1000).toFixed(1);
function scoreHtml(g, units) {
  const done = g.status === 'done', sc = g.sc || {};
  if (!units.length) return '<section class="card"><h3>Scores</h3><p class="muted">' + (g.mode === 'team' ? 'Make the teams first.' : 'Pick who\u2019s playing first.') + '</p></section>';
  const cu = curUnit(g, units), left = units.filter(u => sc[u.id] == null).length;
  const pl = SC.placesFromScores(sc, g.dir), entered = units.filter(u => sc[u.id] != null).sort((a, b) => pl[a.id] - pl[b.id]);
  let h = '<section class="card results">';
  if (cu) {
    const val = C.scval[g.id + cu.id] != null ? C.scval[g.id + cu.id] : (sc[cu.id] == null ? '' : sc[cu.id]), c = g.clock;
    h += '<div class="upnow"><span class="kicker">' + (sc[cu.id] == null ? 'Up now' : 'Changing') + '</span>' + unitLabel(cu) + '</div>' +
      '<div class="sw"><span class="swd" id="swd">' + secs(clockMs(c)) + '</span><span class="sws">sec</span>' +
      (c && c.run ? '<button class="btn sm primary" data-a="sw" data-v="stop">Stop</button>'
        : '<button class="btn sm" data-a="sw" data-v="start">' + (c && c.ms ? 'Resume' : '\u23F1 Start') + '</button>' + (c ? '<button class="btn sm" data-a="sw" data-v="reset">Reset</button>' : '')) + '</div>' +
      '<div class="scoreline"><input id="scin" type="number" inputmode="decimal" step="any" data-f="scin" data-id="' + cu.id + '" value="' + esc(val) + '" placeholder="' + (g.dir === 'low' ? 'Time' : 'Score') + '" aria-label="' + esc(cu.name) + '\u2019s ' + (g.dir === 'low' ? 'time' : 'score') + '">' +
      (g.unit ? '<span>' + esc(g.unit) + '</span>' : '') + '</div>' +
      '<button class="btn primary big" data-a="scsave" data-id="' + cu.id + '">Save' + (left > 1 || sc[cu.id] != null ? ' & next' : '') + ' \u203A</button>';
  } else {
    h += '<div class="upnow"><span class="kicker">Everyone\u2019s had a turn</span><b>Give out the points below</b></div>';
  }
  h += '<p class="muted small">Tap anyone to make them next, or to change their ' + (g.dir === 'low' ? 'time' : 'score') + '.</p><div class="chips">' +
    units.map(u => '<button class="chip' + (sc[u.id] != null ? ' on' : '') + (cu && cu.id === u.id ? ' cur' : '') + '" data-a="scpick" data-id="' + u.id + '">' + (u.team ? '' : bauble(P().players[u.id] || {})) + esc(u.name) +
      (sc[u.id] != null ? ' <em>' + esc(fmt(sc[u.id], g)) + '</em>' : '') + '</button>').join('') + '</div>';
  if (entered.length) h += '<h3 style="margin-top:14px">So far</h3><ol class="sofar">' + entered.map(u => '<li><span class="pl">' + ord(pl[u.id]) + '</span><span class="nm">' + esc(u.name) + '</span><b>' + esc(fmt(sc[u.id], g)) + '</b>' +
    '<button class="x" data-a="scdel" data-id="' + u.id + '" aria-label="Remove ' + esc(u.name) + '\u2019s score">\u2715</button></li>').join('') + '</ol>';
  h += '<p class="preview">' + previewHtml(g, { scores: sc }, units) + '</p>' +
    '<button class="btn ' + (left ? '' : 'primary ') + 'big" data-a="saveresult" data-id="' + g.id + '"' + (entered.length ? '' : ' disabled') + '>' + (done ? 'Update results' : left ? 'Finish early: give out points' : 'Finish: give out points and show on TV') + '</button>' +
    (done ? '<button class="link danger" data-a="clearresult" data-id="' + g.id + '">Remove these results</button>' : '') + '</section>';
  return h;
}
function tickClock() {
  const el = document.getElementById('swd'), g = C.sub[0] === 'game' && P() && game(C.sub[1]);
  if (el && g && g.clock && g.clock.run) el.textContent = secs(clockMs(g.clock));
}
/** Places after one is taken back: everyone keeps their order and ties, numbered 1, 1, 3... */
function renumber(pl) {
  const ids = Object.keys(pl).sort((a, b) => pl[a] - pl[b]), out = {};
  ids.forEach((id, i) => { out[id] = i && pl[id] === pl[ids[i - 1]] ? out[ids[i - 1]] : i + 1; });
  return out;
}

/* ================= Leaderboard ================= */
function boardHtml() {
  const rows = SC.standings(P().players, C.entries), me = FB.uid();
  let h = '<section class="card"><p class="muted small" style="margin-top:0">Tap someone for a bonus or penalty (best sweater, cheating, good sport\u2026).</p>';
  rows.forEach(r => {
    const open = C.open === 'b_' + r.id;
    h += '<div class="brow' + (open ? ' open' : '') + '"><button class="brow-h" data-a="openb" data-id="' + r.id + '"><span class="rank">' + r.rank + '</span>' + bauble(r) + '<b>' + esc(r.name) + '</b><span class="tot">' + r.total + '</span></button>';
    if (open) h += '<div class="bonus"><input type="text" maxlength="40" id="bn_' + r.id + '" placeholder="Why (optional)" aria-label="Reason">' +
      '<div class="inline">' + [-5, -2, -1, 1, 2, 5].map(n => '<button class="btn sm ' + (n > 0 ? 'plus' : 'minus') + '" data-a="bonus" data-id="' + r.id + '" data-v="' + n + '">' + (n > 0 ? '+' : '\u2212') + Math.abs(n) + '</button>').join('') + '</div></div>';
    h += '</div>';
  });
  if (!rows.length) h += '<p class="muted">Add players to see the leaderboard.</p>';
  h += '</section>';
  const hist = C.entries.slice().reverse();
  if (hist.length) {
    const mine = hist.find(e => e.by === me);
    h += '<section class="card"><h3>History</h3>' + (mine ? '<button class="btn sm" data-a="undo" data-id="' + mine.id + '">Undo my last: ' + esc(entryLabel(mine)) + '</button>' : '') +
      hist.map(e => '<div class="hrow"><span><b>' + esc(entryLabel(e)) + '</b><small class="muted">' + Object.keys(e.awards || {}).map(id => esc(pname(id)) + ' ' + (e.awards[id] > 0 ? '+' : '') + e.awards[id]).join(', ') + (e.by === me ? ' \u00B7 by you' : '') + '</small></span>' +
        (e.type === 'result' ? '<button class="btn sm" data-a="go" data-v="game/' + e.gameId + '">Edit</button>' : '<button class="btn sm" data-a="undo" data-id="' + e.id + '">Delete</button>') + '</div>').join('') + '</section>';
  }
  return h;
}
function entryLabel(e) {
  if (e.type === 'result') { const g = game(e.gameId); return (g ? g.name : 'A game') + ' results'; }
  const id = Object.keys(e.awards || {})[0], n = id ? e.awards[id] : 0;
  return (n > 0 ? 'Bonus +' : 'Penalty ') + n + ' ' + pname(id) + (e.note ? ': ' + e.note : '');
}

/* ================= TV & share ================= */
function tvHtml() {
  const p = P(), tv = p.tv || {}, o = p.opts || {}, fin = tv.finale == null ? -1 : tv.finale, seg = (a, cur, opts) => '<div class="seg">' + opts.map(x => '<button class="' + (cur === x[0] ? 'on' : '') + '" data-a="' + a + '" data-v="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>';
  const tl = tvLink(C.code), kl = C.key ? keeperLink(C.code, C.key) : '';
  const finSteps = ['Reveal 3rd place', 'Reveal 2nd place', 'Reveal the winner!'];
  let h = setupBar(3, '', '');
  h += '<section class="card"><h2>On the TV</h2><a class="btn primary" href="' + esc(tl) + '" target="_blank" rel="noopener">Open the TV screen</a>' +
    '<label>Show between games</label>' + seg('tvview', tv.view || 'auto', [['auto', 'Auto'], ['board', 'Leaderboard'], ['sleigh', 'Sleigh race']]) +
    '<p class="muted small">Auto switches between the leaderboard and the sleigh race.</p>' +
    '<button class="btn" data-a="showlast">Show the last results again</button></section>';
  h += '<details class="card"' + (C.setup ? ' open' : '') + '><summary><h3>How to get it on the TV</h3></summary><ul class="tips">' +
    '<li><b>Laptop + Chromecast (best):</b> open the TV screen in Chrome, then \u22EE menu \u2192 Cast\u2026 \u2192 Sources \u2192 Cast tab, and pick the TV. Press F11 or the \u26F6 button for full screen.</li>' +
    '<li><b>Android phone:</b> open the TV screen, turn the phone sideways, turn on Do Not Disturb, then Quick Settings \u2192 Screen Cast (or Google Home \u2192 the TV \u2192 Cast my screen).</li>' +
    '<li><b>iPhone + AirPlay:</b> needs an Apple TV or an AirPlay TV. Open the TV screen in Safari, turn sideways, Do Not Disturb on, then Control Centre \u2192 Screen Mirroring.</li>' +
    '<li><b>HDMI:</b> plug the laptop in, open the TV screen on the TV\u2019s display, and press F11 for full screen.</li>' +
    '<li><b>Smart TV browser:</b> open the TV link, or go to the home page and type the party code.</li>' +
    '<li>Tap <b>Turn on sound</b> on the TV screen once, for the sleigh bells and fanfare.</li></ul></details>';
  h += '<section class="card finale"><h2>\u{1F3C6} The finale</h2>' + (fin < 0
    ? '<p class="muted small">At the end of the night: a drumroll, then 3rd, 2nd and the winner, one tap at a time.</p><button class="btn primary" data-a="finale" data-v="0">Start the finale</button>'
    : '<p>' + (fin === 0 ? 'Drumroll on the TV\u2026' : ['', '3rd place is showing.', '2nd place is showing.', 'The winner is showing! \u{1F389}'][fin]) + '</p>' +
      (fin < 3 ? '<button class="btn primary big" data-a="finale" data-v="' + (fin + 1) + '">' + finSteps[fin] + '</button>' : '') +
      '<button class="btn" data-a="finale" data-v="-1">End the finale</button>') + '</section>';
  h += '<section class="card share"><h2>Add a scorekeeper</h2><p class="muted small">They scan this with their phone camera and can enter scores too. Only share it with people you trust to keep score.</p>' +
    (kl ? '<div class="qr">' + qrSvg(kl, 'Scorekeeper QR code') + '</div><div class="inline"><button class="btn sm" data-a="sharekeeper">Share link</button><button class="btn sm" data-a="copykeeper">Copy link</button></div>' : '<p>Loading\u2026</p>') + '</section>';
  h += '<section class="card share"><h2>TV link</h2><p class="muted small">Open this on whatever is showing the TV. Anyone with it can watch but not change scores.</p>' +
    '<div class="qr">' + qrSvg(tl, 'TV screen QR code') + '</div><p class="center">Party code <b class="code">' + esc(C.code) + '</b></p>' +
    '<div class="inline"><button class="btn sm" data-a="copytv">Copy link</button></div></section>';
  h += '<section class="card"><h2>Options</h2>' +
    toggle('coal', o.coal, 'Lump of coal for last place', 'Just for fun. Turn off if anyone minds.') +
    toggle('sound', o.sound, 'Sound effects', 'Sleigh bells and a fanfare, from the TV screen.') +
    toggle('lite', o.lite, 'Lite mode', 'Less snow and confetti, if casting looks choppy.') +
    '<label for="ttl">Title on the TV</label><div class="inline"><input id="ttl" type="text" maxlength="60" value="' + esc(p.title) + '"><button class="btn sm" data-a="title">Save</button></div></section>';
  return h;
}
const toggle = (k, on, title, sub) => '<button class="tog' + (on ? ' on' : '') + '" data-a="opt" data-v="' + k + '" role="switch" aria-checked="' + !!on + '"><span><b>' + title + '</b><small class="muted">' + sub + '</small></span><i></i></button>';

/* ================= actions ================= */
function onKey(e) {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'pname') { e.preventDefault(); addPlayers(); }
  else if (e.target.id === 'scin') { e.preventDefault(); act('scsave', { dataset: { id: e.target.dataset.id } }); }
  else if (/^rn_/.test(e.target.id)) { e.preventDefault(); act('rename', { dataset: { id: e.target.id.slice(3) } }); }
}
function onInput(e) {
  const f = e.target.dataset.f; if (!f) return;
  if (f === 'scin') { const g = game(C.sub[1]); if (g) C.scval[g.id + e.target.dataset.id] = e.target.value; }
  if (C.gform) { const m = { gname: 'name', gdesc: 'desc', gwin: 'winPts', gpts: 'pts', gunit: 'unit' }; if (m[f]) C.gform[m[f]] = e.target.value; }
}
function onClick(e) {
  const sum = e.target.closest('summary');
  if (sum) { const d = sum.parentElement; setTimeout(() => { C.open = d.open ? d.dataset.open : null; }, 0); return; }
  const el = e.target.closest('[data-a]'); if (!el) return;
  act(el.dataset.a, el);
}

async function act(a, el) {
  const id = el.dataset.id, v = el.dataset.v, p = P(), g = C.sub[0] === 'game' ? game(C.sub[1]) : null;
  switch (a) {
    case 'go': return go(v);
    case 'back': return back();
    case 'setupgo': C.setup = true; sessionStorage.setItem('xg_setup_' + C.code, '1'); return go(v);
    case 'setupdone': C.setup = false; sessionStorage.removeItem('xg_setup_' + C.code); return go('');
    // players
    case 'addplayer': return addPlayers();
    case 'openp': case 'openb': { const k = (a === 'openp' ? 'p_' : 'b_') + id; C.open = C.open === k ? null : k; return render(); }
    case 'rename': { const n = (document.getElementById('rn_' + id).value || '').trim(); if (!n) return; if (dupName(n, id)) return toast(n + ' is already playing.', true); C.open = null; return save({ ['players.' + id + '.name']: n }); }
    case 'emoji': return save({ ['players.' + id + '.emoji']: v });
    case 'color': return save({ ['players.' + id + '.color']: v });
    case 'removeplayer': if (confirm('Remove ' + pname(id) + '? Their points stop counting.')) { C.open = null; save({ ['players.' + id + '.gone']: true }); } return;
    case 'merge': return mergePlayers(id, document.getElementById('mg_' + id).value);
    // games
    case 'gf': C.gform[el.dataset.f] = v; return render();
    case 'savegame': return saveGame();
    case 'deletegame': if (confirm('Delete ' + C.gform.name + '? Its results are removed too.')) { const gid = C.gform.id; C.gform = null; if (resultOf(gid)) FB.removeEntry(C.code, 'r_' + gid); save(Object.assign({ ['games.' + gid + '.gone']: true }, p.live === gid ? { live: null } : {})); go('games'); } return;
    case 'move': return moveGame(id, +v);
    case 'skip': return save({ ['games.' + id + '.status']: 'skip' });
    case 'unskip': return save({ ['games.' + id + '.status']: 'todo' });
    case 'startgame': {
      const ch = { live: id, ['games.' + id + '.status']: 'live', 'tv.show': null };
      if (p.live && p.live !== id && game(p.live) && game(p.live).status === 'live') ch['games.' + p.live + '.status'] = 'todo';
      save(ch); return go('game/' + id);
    }
    case 'stopgame': if (!confirm('Stop ' + game(id).name + '? It goes back to the lineup.')) return; save({ live: null, ['games.' + id + '.status']: 'todo' }); return go('');
    // who's in, teams, heats
    case 'toggleplayer': case 'everyone': {
      let ins = a === 'everyone' ? [] : SC.gamePlayers(g, p.players).map(x => x.id);
      if (a === 'toggleplayer') ins = ins.indexOf(id) !== -1 ? ins.filter(x => x !== id) : ins.concat(id);
      if (ins.length === players().length) ins = [];
      return save({ ['games.' + g.id + '.in']: ins });
    }
    case 'randteams': {
      C.teamN = +v;
      if ((g.teams || []).length && !confirm('Make new random teams? The current teams are replaced.')) return render();
      return save({ ['games.' + g.id + '.teams']: SC.randomTeams(SC.gamePlayers(g, p.players).map(x => x.id), +v), ['games.' + g.id + '.heats']: [] });
    }
    case 'moveplayer': {
      const teams = JSON.parse(JSON.stringify(g.teams || [])); if (!teams.length) return;
      const from = teams.findIndex(t => (t.members || []).indexOf(id) !== -1);
      if (from !== -1) teams[from].members = teams[from].members.filter(x => x !== id);
      teams[(from + 1) % teams.length].members.push(id);
      return save({ ['games.' + g.id + '.teams']: teams });
    }
    case 'renameteam': {
      const teams = JSON.parse(JSON.stringify(g.teams || [])), n = prompt('Team name', teams[+v].name);
      if (!n || !n.trim()) return; teams[+v].name = n.trim().slice(0, 30); return save({ ['games.' + g.id + '.teams']: teams });
    }
    case 'addteam': return save({ ['games.' + g.id + '.teams']: (g.teams || []).concat({ id: SC.newId('t'), name: 'Team ' + ((g.teams || []).length + 1), members: [] }) });
    case 'makeheats': { const units = SC.unitsOf(g, p.players); if (units.length < 3) return toast('Heats need at least 3 ' + (g.mode === 'team' ? 'teams' : 'players') + '.', true); return save({ ['games.' + g.id + '.heats']: SC.makeHeats(units.map(u => u.id), +v).map(x => ({ u: x })), ['games.' + g.id + '.heat']: 0 }); }
    case 'heat': return save({ ['games.' + g.id + '.heat']: Math.max(0, Math.min((g.heats || []).length - 1, (g.heat || 0) + +v)) });
    case 'clearheats': return save({ ['games.' + g.id + '.heats']: [], ['games.' + g.id + '.heat']: 0 });
    // results: placings and winners
    case 'tie': C.tie = !C.tie; return render();
    case 'place': {
      const d = draftOf(g), pl = d.places = d.places || {};
      if (pl[id]) { delete pl[id]; d.places = renumber(pl); }
      else { const vals = Object.values(pl), n = vals.length; pl[id] = C.tie && n ? Math.max.apply(null, vals) : n + 1; C.tie = false; }
      return render();
    }
    case 'win': { const d = draftOf(g), w = d.winners || []; d.winners = w.indexOf(id) !== -1 ? w.filter(x => x !== id) : w.concat(id); return render(); }
    case 'cleardraft': C.draft[id] = {}; C.tie = false; return render();
    // results: one at a time
    case 'scpick': return save({ ['games.' + g.id + '.cur']: id, ['games.' + g.id + '.clock']: null });
    case 'scsave': {
      const inp = document.getElementById('scin'), raw = (inp && inp.value || '').trim().replace(',', '.');
      if (raw === '' || !isFinite(+raw)) { toast('Type a ' + (g.dir === 'low' ? 'time' : 'score') + ' first' + (g.dir === 'low' ? ', or use the stopwatch.' : '.'), true); if (inp) inp.focus(); return; }
      const units = SC.unitsOf(g, p.players), sc = Object.assign({}, g.sc || {}, { [id]: +raw });
      const i = units.findIndex(u => u.id === id), after = units.slice(i + 1).concat(units.slice(0, i)).find(u => sc[u.id] == null);
      delete C.scval[g.id + id];
      if (inp) inp.blur();
      toast(pname(id) === '?' ? 'Saved' : pname(id) + ': ' + fmt(+raw, g));
      return save({ ['games.' + g.id + '.sc.' + id]: +raw, ['games.' + g.id + '.cur']: after ? after.id : null, ['games.' + g.id + '.clock']: null });
    }
    case 'scdel': if (!confirm('Remove ' + pname(id) + '\u2019s ' + (g.dir === 'low' ? 'time' : 'score') + '?')) return; return save({ ['games.' + g.id + '.sc.' + id]: undefined, ['games.' + g.id + '.cur']: id });
    case 'sw': {
      const c = g.clock;
      if (v === 'start') return save({ ['games.' + g.id + '.clock']: { run: true, t0: Date.now() - (c && !c.run ? c.ms || 0 : 0) } });
      if (v === 'reset') return save({ ['games.' + g.id + '.clock']: null });
      const ms = clockMs(c), s = secs(ms), cu = curUnit(g, SC.unitsOf(g, p.players));
      if (cu) C.scval[g.id + cu.id] = s;
      return save({ ['games.' + g.id + '.clock']: { run: false, ms: ms } });
    }
    case 'saveresult': return saveResult(id);
    case 'clearresult':
      if (!confirm('Remove the results of ' + game(id).name + '? Their points come off the board.')) return;
      FB.removeEntry(C.code, 'r_' + id); delete C.draft[id];
      return save({ ['games.' + id + '.status']: 'todo' });
    // leaderboard
    case 'bonus': {
      const note = ((document.getElementById('bn_' + id) || {}).value || '').trim().slice(0, 40), n = +v;
      FB.saveEntry(C.code, SC.newId('b'), { type: 'bonus', awards: { [id]: n }, note: note }).catch(err => toast('Couldn\u2019t save: ' + err.code, true));
      save({ 'tv.show': { type: 'bonus', pid: id, n: n, note: note, t: Date.now() } });
      toast((n > 0 ? '+' : '') + n + ' for ' + pname(id)); C.open = null; return render();
    }
    case 'undo': {
      const e = C.entries.find(x => x.id === id); if (!e) return;
      if (!confirm('Undo ' + entryLabel(e) + '?')) return;
      FB.removeEntry(C.code, id);
      if (e.type === 'result' && game(e.gameId)) save({ ['games.' + e.gameId + '.status']: 'todo' });
      return;
    }
    // TV
    case 'tvview': return save({ 'tv.view': v });
    case 'showlast': {
      const last = C.entries.filter(e => e.type === 'result').sort((a, b) => (b.saved || b.t || 0) - (a.saved || a.t || 0))[0];
      if (!last) return toast('No results yet.', true);
      toast('Showing ' + game(last.gameId).name + ' results'); return save({ 'tv.show': { type: 'result', gameId: last.gameId, t: Date.now() } });
    }
    case 'finale': return save({ 'tv.finale': +v, 'tv.show': null });
    case 'opt': return save({ ['opts.' + v]: !(p.opts || {})[v] });
    case 'title': { const t = document.getElementById('ttl').value.trim(); if (t) { save({ title: t }); toast('Title saved'); } return; }
    case 'sharekeeper': return shareLink(p.title, 'Help keep score at ' + p.title + ':', keeperLink(C.code, C.key));
    case 'copykeeper': return copyText(keeperLink(C.code, C.key), 'Scorekeeper link');
    case 'copytv': return copyText(tvLink(C.code), 'TV link');
  }
}

function dupName(n, except) { return players().some(p => p.id !== except && p.name.toLowerCase() === n.toLowerCase()); }
function addPlayers() {
  const inp = document.getElementById('pname'), names = (inp.value || '').split(/[,\n]/).map(s => s.trim().slice(0, 30)).filter(Boolean);
  if (!names.length) return;
  const count = Object.keys(P().players || {}).length, ch = {}, skipped = [], seen = {};
  names.forEach((n, i) => {
    if (dupName(n) || seen[n.toLowerCase()]) { skipped.push(n); return; }
    seen[n.toLowerCase()] = 1;
    const id = SC.newId('p'), k = count + i;
    ch['players.' + id] = { id: id, name: n, color: SC.COLORS[k % SC.COLORS.length], emoji: SC.EMOJIS[k % SC.EMOJIS.length], order: Date.now() + i };
  });
  inp.value = '';
  inp.focus();
  if (skipped.length) toast(skipped.join(', ') + (skipped.length > 1 ? ' are' : ' is') + ' already playing.', true);
  if (Object.keys(ch).length) save(ch);
}
async function mergePlayers(from, to) {
  if (!to) return toast('Pick who to merge into.', true);
  if (!confirm('Merge ' + pname(from) + ' into ' + pname(to) + '? ' + pname(from) + '\u2019s points move to ' + pname(to) + '.')) return;
  C.entries.forEach(e => {
    if (!e.awards || e.awards[from] == null) return;
    const aw = Object.assign({}, e.awards); aw[to] = (aw[to] || 0) + aw[from]; delete aw[from];
    const data = Object.assign({}, e); delete data.id; data.awards = aw;
    FB.saveEntry(C.code, e.id, data);
  });
  const ch = { ['players.' + from + '.gone']: true };
  games().forEach(g => {
    if (Array.isArray(g.in) && g.in.indexOf(from) !== -1) ch['games.' + g.id + '.in'] = g.in.filter(x => x !== from).concat(g.in.indexOf(to) === -1 ? [to] : []);
    if ((g.teams || []).some(t => (t.members || []).indexOf(from) !== -1)) ch['games.' + g.id + '.teams'] = g.teams.map(t => Object.assign({}, t, { members: (t.members || []).map(x => x === from ? to : x).filter((x, i, a) => a.indexOf(x) === i) }));
    if (g.sc && g.sc[from] != null && g.sc[to] == null) { ch['games.' + g.id + '.sc.' + to] = g.sc[from]; ch['games.' + g.id + '.sc.' + from] = undefined; }
  });
  C.open = null; save(ch); toast('Merged');
}
function saveGame() {
  const f = C.gform, name = (document.getElementById('gname').value || '').trim();
  if (!name) return toast('Give the game a name.', true);
  const pts = String(f.pts || '').split(/[,\s]+/).filter(Boolean).map(Number).filter(n => isFinite(n)).slice(0, 20);
  const g = { name: name.slice(0, 60), desc: (f.desc || '').trim().slice(0, 240), kind: f.kind, mode: f.mode, pts: pts.length ? pts : SC.DEFAULT_PTS, winPts: +f.winPts || 5, dir: f.dir, use: f.use, unit: ((f.unit || '').trim() || (f.kind === 'score' && f.dir === 'low' ? 'sec' : '')).slice(0, 14) };
  const ch = {};
  if (f.id) Object.keys(g).forEach(k => { ch['games.' + f.id + '.' + k] = g[k]; });
  else { const id = SC.newId('g'); ch['games.' + id] = Object.assign({ id: id, status: 'todo', order: games().reduce((m, x) => Math.max(m, x.order || 0), 0) + 1, in: [], teams: [], heats: [], heat: 0 }, g); }
  C.gform = null; save(ch); toast(f.id ? 'Saved' : name + ' added');
  back();
}
function moveGame(id, dir) {
  const gs = games(), i = gs.findIndex(g => g.id === id), j = i + dir;
  if (j < 0 || j >= gs.length) return;
  save({ ['games.' + gs[i].id + '.order']: gs[j].order || j, ['games.' + gs[j].id + '.order']: gs[i].order || i });
}
function saveResult(gid) {
  const g = game(gid), units = SC.unitsOf(g, P().players);
  const raw = g.kind === 'score' ? { scores: Object.assign({}, g.sc || {}) } : JSON.parse(JSON.stringify(draftOf(g))), aw = SC.awardsFor(g, raw, units);
  if (!Object.keys(aw).length && !confirm('Nobody gets points from this. Save anyway?')) return;
  if (g.kind === 'score') { const left = units.filter(u => raw.scores[u.id] == null).length; if (left && g.status !== 'done' && !confirm(left + (left === 1 ? ' hasn\u2019t' : ' haven\u2019t') + ' had a turn yet. Finish anyway?')) return; }
  const prev = resultOf(gid), first = !prev;
  FB.saveEntry(C.code, 'r_' + gid, { type: 'result', gameId: gid, raw: raw, awards: aw, t: prev ? prev.t : Date.now(), saved: Date.now(), units: units.map(u => ({ id: u.id, name: u.name, team: !!u.team, members: u.members })) })
    .catch(e => toast('Couldn\u2019t save: ' + (e.code || e.message), true));
  const ch = { ['games.' + gid + '.status']: 'done', ['games.' + gid + '.clock']: null };
  if (P().live === gid) ch.live = null;
  if (first) ch['tv.show'] = { type: 'result', gameId: gid, t: Date.now() };
  save(ch);
  delete C.draft[gid]; C.tie = false;
  toast(first ? 'Saved! Results are on the TV' : 'Results updated');
  go('');
}
