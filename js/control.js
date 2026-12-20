// The scorekeeper screens (phones and the laptop): Now (the game being played), Games, Players, Board and TV.
// Every change goes straight to the shared party, so all scorekeepers and the TV see it.
import { esc, toast, qrSvg, copyText, shareLink, tvLink, keeperLink, keepAwake, rememberParty } from './util.js';
import * as SC from './score.js';

const TABS = [['now', 'Now', '\u25B6'], ['games', 'Games', '\u{1F3B2}'], ['players', 'Players', '\u{1F465}'], ['board', 'Board', '\u{1F3C6}'], ['tv', 'TV & share', '\u{1F4FA}']];
let C, FB, root;

export async function start(el, fb, code) {
  FB = fb; root = el;
  C = { code: code, party: undefined, entries: [], tab: sessionStorage.getItem('xg_tab_' + code) || 'now', focus: null, draft: {}, tie: false,
    keeper: await fb.isKeeper(code), key: '', open: null, gform: null, sync: {}, later: false, pdown: false, heatSize: 2, teamN: 2 };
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
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', onKey);
  root.addEventListener('focusout', onFocusOut);
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('pointerup', onUp, true);
  document.addEventListener('pointercancel', onUp, true);
  window.addEventListener('online', ask); window.addEventListener('offline', ask);
  return () => {
    offP(); offE();
    root.removeEventListener('click', onClick); root.removeEventListener('change', onChange); root.removeEventListener('input', onInput);
    root.removeEventListener('keydown', onKey); root.removeEventListener('focusout', onFocusOut);
    document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('pointerup', onUp, true); document.removeEventListener('pointercancel', onUp, true);
    window.removeEventListener('online', ask); window.removeEventListener('offline', ask);
  };
}

/* ----- redrawing without losing taps or typing -----
   Changes from other scorekeepers arrive at any moment. Redrawing while you're typing would lose your place, and
   redrawing between finger down and finger up would lose the tap, so those wait until you're done. */
const typing = () => { const a = document.activeElement; return a && root.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(button|checkbox|radio)$/.test(a.type))); };
function ask() { if (C.pdown || typing()) { C.later = true; return; } render(); }
function onDown() { C.pdown = true; }
function onUp() { C.pdown = false; if (C.later && !typing()) setTimeout(() => { if (C.later && !C.pdown && !typing()) render(); }, 0); }
function onFocusOut() { setTimeout(() => { if (C.later && !C.pdown && !typing()) render(); }, 0); }

/* ----- shortcuts to the party ----- */
const P = () => C.party;
const players = () => SC.playerList(P().players);
const games = () => SC.gameList(P().games);
const game = id => (P().games || {})[id];
const pname = id => ((P().players || {})[id] || {}).name || '?';
const save = changes => FB.patch(C.code, changes).catch(e => toast('Couldn\u2019t save: ' + (e.code || e.message), true));
const resultOf = gid => C.entries.find(e => e.id === 'r_' + gid);
const bauble = p => '<span class="bauble" style="--c:' + esc(p.color || '#c33') + '">' + esc(p.emoji || '') + '</span>';
const kindLabel = g => g.kind === 'winner' ? 'Winner gets ' + (g.winPts == null ? 5 : g.winPts) :
  g.kind === 'score' ? (g.use === 'add' ? 'Scores added as points' : (g.dir === 'low' ? 'Lowest' : 'Highest') + ' wins \u00B7 ' + (g.pts || SC.DEFAULT_PTS).join('/')) :
  'Placings \u00B7 ' + (g.pts || SC.DEFAULT_PTS).join('/');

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
  const y = window.scrollY;
  const offline = !navigator.onLine || (C.sync.cache && C.sync.pending);
  root.innerHTML = '<header class="bar"><a href="#" class="home-link" aria-label="Home">\u{1F384}</a><div class="bar-t"><b>' + esc(p.title) + '</b><small>Code ' + esc(C.code) + '</small></div>' +
    '<span class="sync ' + (offline ? 'off' : C.sync.pending ? 'busy' : 'ok') + '">' + (offline ? 'Offline: saved here, sends when back' : C.sync.pending ? 'Saving\u2026' : 'Synced') + '</span></header>' +
    '<main class="pane">' + ({ now: nowHtml, games: gamesHtml, players: playersHtml, board: boardHtml, tv: tvHtml }[C.tab] || nowHtml)() + '</main>' +
    '<nav class="tabs">' + TABS.map(t => '<button data-a="tab" data-v="' + t[0] + '" class="' + (C.tab === t[0] ? 'on' : '') + '"><span aria-hidden="true">' + t[2] + '</span>' + t[1] + '</button>').join('') + '</nav>';
  window.scrollTo(0, y);
}

/* ================= Now ================= */
function nowHtml() {
  const gid = C.focus || P().live, g = gid && game(gid);
  if (g) return gameHtml(g);
  const ps = players(), gs = games(), next = gs.filter(x => x.status !== 'done' && x.status !== 'skip');
  let h = '';
  if (!ps.length || !gs.length) {
    h += '<section class="card"><h2>Get set up</h2><ol class="steps">' +
      '<li class="' + (ps.length ? 'done' : '') + '"><button class="link" data-a="tab" data-v="players">Add the players</button>' + (ps.length ? ' (' + ps.length + ')' : '') + '</li>' +
      '<li class="' + (gs.length ? 'done' : '') + '"><button class="link" data-a="tab" data-v="games">Add the games</button>' + (gs.length ? ' (' + gs.length + ')' : '') + ' \u2014 you can add more during the party</li>' +
      '<li><button class="link" data-a="tab" data-v="tv">Put the leaderboard on the TV</button></li></ol></section>';
  }
  if (next.length) {
    const g0 = next[0];
    h += '<section class="card up"><span class="kicker">Up next</span><h2>' + esc(g0.name) + '</h2>' + (g0.desc ? '<p>' + esc(g0.desc) + '</p>' : '') +
      '<p class="muted">' + esc(kindLabel(g0)) + (g0.mode === 'team' ? ' \u00B7 Teams' : '') + '</p>' +
      '<button class="btn primary big" data-a="startgame" data-id="' + g0.id + '">Start ' + esc(g0.name) + '</button></section>';
    if (next.length > 1) h += '<section class="card"><h3>Or start another</h3>' + next.slice(1).map(x =>
      '<div class="lrow"><span><b>' + esc(x.name) + '</b><small class="muted">' + esc(kindLabel(x)) + '</small></span><button class="btn sm" data-a="startgame" data-id="' + x.id + '">Start</button></div>').join('') + '</section>';
  } else if (gs.length) {
    h += '<section class="card"><h2>All games played \u{1F389}</h2><p>Add another game, or crown the winners with the finale on the TV.</p>' +
      '<button class="btn primary" data-a="tab" data-v="tv">Go to the finale</button><button class="btn" data-a="newgame">Add a game</button></section>';
  }
  if (gs.length) h += '<button class="btn" data-a="newgame">+ Add a game</button>';
  return h;
}

function gameHtml(g) {
  const live = P().live === g.id, done = g.status === 'done', all = players(), ins = SC.gamePlayers(g, P().players), units = SC.unitsOf(g, P().players);
  let h = '<section class="card game"><div class="gtop"><span class="kicker">' + (live ? 'Playing now' : done ? 'Editing results' : 'Game') + '</span>' +
    '<button class="link" data-a="editgame" data-id="' + g.id + '">Edit game</button></div><h2>' + esc(g.name) + '</h2>' +
    (g.desc ? '<p>' + esc(g.desc) + '</p>' : '') + '<p class="muted">' + esc(kindLabel(g)) + (g.mode === 'team' ? ' \u00B7 Teams' : '') + '</p></section>';

  // who's playing
  const everyone = !Array.isArray(g.in) || !g.in.length;
  h += '<details class="card"' + (C.open === 'who' ? ' open' : '') + ' data-open="who"><summary><h3>Who\u2019s playing</h3><span class="muted">' + (everyone ? 'Everyone (' + all.length + ')' : ins.length + ' of ' + all.length) + '</span></summary>' +
    '<div class="chips">' + all.map(p => '<button class="chip' + (ins.indexOf(p) !== -1 ? ' on' : '') + '" data-a="toggleplayer" data-id="' + p.id + '">' + bauble(p) + esc(p.name) + '</button>').join('') + '</div>' +
    (everyone ? '' : '<button class="link" data-a="everyone">Everyone plays</button>') + '</details>';

  // teams
  if (g.mode === 'team') {
    const teams = g.teams || [], inTeam = {};
    teams.forEach((t, i) => (t.members || []).forEach(id => { inTeam[id] = i; }));
    const loose = ins.filter(p => inTeam[p.id] === undefined);
    h += '<section class="card"><h3>Teams</h3><div class="inline"><span class="muted">Random:</span>' + [2, 3, 4, 5, 6].map(n =>
      '<button class="btn sm' + (C.teamN === n ? ' on' : '') + '" data-a="randteams" data-v="' + n + '">' + n + ' teams</button>').join('') + '</div>' +
      (teams.length ? '<p class="muted small">Tap a name to move them to the next team. Tap a team name to rename it.</p>' : '<p class="muted small">Make random teams, then move people around if you need to.</p>') +
      teams.map((t, i) => '<div class="team"><button class="team-n" data-a="renameteam" data-v="' + i + '">' + esc(t.name) + '</button><div class="chips">' +
        (t.members || []).filter(id => ins.some(p => p.id === id)).map(id => '<button class="chip on" data-a="moveplayer" data-id="' + id + '">' + esc(pname(id)) + '</button>').join('') + '</div></div>').join('') +
      (teams.length && loose.length ? '<div class="team loose"><span class="team-n">Not on a team</span><div class="chips">' + loose.map(p => '<button class="chip" data-a="moveplayer" data-id="' + p.id + '">' + esc(p.name) + '</button>').join('') + '</div></div>' : '') +
      (teams.length ? '<button class="link" data-a="addteam">+ Add a team</button>' : '') + '</section>';
  }

  // heats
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

  h += resultsHtml(g, units);
  h += '<div class="inline end">' + (live ? '<button class="link" data-a="stopgame" data-id="' + g.id + '">Stop: back to the lineup</button>' : '') +
    (C.focus ? '<button class="link" data-a="unfocus">Close</button>' : '') + '</div>';
  return h;
}

function draftOf(g) {
  if (!C.draft[g.id]) { const r = resultOf(g.id); C.draft[g.id] = r && r.raw ? JSON.parse(JSON.stringify(r.raw)) : {}; }
  return C.draft[g.id];
}
function resultsHtml(g, units) {
  const d = draftOf(g), done = g.status === 'done';
  if (!units.length) return '<section class="card"><h3>Results</h3><p class="muted">' + (g.mode === 'team' ? 'Make the teams first.' : 'Pick who\u2019s playing first.') + '</p></section>';
  let h = '<section class="card results"><h3>Results</h3>';
  if (g.kind === 'winner') {
    const w = d.winners || [];
    h += '<p class="muted small">Tap the winner' + (g.mode === 'team' ? ' (team)' : '') + '. Tap more than one for a tie.</p><div class="pick">' +
      units.map(u => '<button class="pickb' + (w.indexOf(u.id) !== -1 ? ' on' : '') + '" data-a="win" data-id="' + u.id + '">' + (w.indexOf(u.id) !== -1 ? '<i class="place">\u{1F451}</i>' : '') + unitLabel(u) + '</button>').join('') + '</div>';
  } else if (g.kind === 'score') {
    const sc = d.scores || {};
    h += '<p class="muted small">' + (g.use === 'add' ? 'Each number is added as points.' : (g.dir === 'low' ? 'Lowest' : 'Highest') + ' number wins. Times can be in seconds.') + '</p>' +
      units.map(u => '<label class="scorein"><span>' + unitLabel(u) + '</span><input type="number" inputmode="decimal" step="any" data-f="score" data-id="' + u.id + '" value="' + (sc[u.id] == null ? '' : esc(sc[u.id])) + '" placeholder="\u2013"></label>').join('');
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
function previewHtml(g, d, units) {
  const aw = SC.awardsFor(g, d, units), ids = Object.keys(aw).sort((a, b) => aw[b] - aw[a]);
  return ids.length ? 'Points: ' + ids.map(id => esc(pname(id)) + ' <b>+' + aw[id] + '</b>').join(', ') : 'No points yet.';
}
const ord = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
function unitLabel(u) {
  if (u.team) return '<span class="ul"><b>' + esc(u.name) + '</b><small>' + u.members.map(id => esc(pname(id))).join(', ') + '</small></span>';
  const p = P().players[u.id] || {};
  return '<span class="ul">' + bauble(p) + '<b>' + esc(u.name) + '</b></span>';
}
/** Places after one is taken back: everyone keeps their order and ties, numbered 1, 1, 3... */
function renumber(pl) {
  const ids = Object.keys(pl).sort((a, b) => pl[a] - pl[b]), out = {};
  ids.forEach((id, i) => { out[id] = i && pl[id] === pl[ids[i - 1]] ? out[ids[i - 1]] : i + 1; });
  return out;
}

/* ================= Games ================= */
function gamesHtml() {
  if (C.gform) return gameFormHtml();
  const gs = games();
  let h = '<section class="card"><h2>Games</h2><p class="muted small">In the order you plan to play them. Add, skip or reorder any time, even mid-party.</p>' +
    '<button class="btn primary" data-a="newgame">+ Add a game</button></section>';
  gs.forEach((g, i) => {
    const st = g.status || 'todo';
    h += '<section class="card gitem ' + st + '"><div class="gi-top"><span class="num">' + (i + 1) + '</span><div class="gi-t"><b>' + esc(g.name) + '</b><small class="muted">' + esc(kindLabel(g)) + (g.mode === 'team' ? ' \u00B7 Teams' : '') + '</small></div>' +
      '<span class="status">' + ({ todo: 'Not played', live: '\u25B6 Playing', done: '\u2713 Done', skip: 'Skipped' }[st]) + '</span></div>' +
      '<div class="inline">' +
      (st === 'todo' ? '<button class="btn sm primary" data-a="startgame" data-id="' + g.id + '">Start</button>' : '') +
      (st === 'live' ? '<button class="btn sm primary" data-a="tab" data-v="now">Open</button>' : '') +
      (st === 'done' ? '<button class="btn sm" data-a="focus" data-id="' + g.id + '">Results</button>' : '') +
      '<button class="btn sm" data-a="editgame" data-id="' + g.id + '">Edit</button>' +
      (st === 'todo' ? '<button class="btn sm" data-a="skip" data-id="' + g.id + '">Skip</button>' : st === 'skip' ? '<button class="btn sm" data-a="unskip" data-id="' + g.id + '">Bring back</button>' : '') +
      '<span class="grow"></span><button class="btn sm icon" data-a="move" data-id="' + g.id + '" data-v="-1" aria-label="Move up"' + (i ? '' : ' disabled') + '>\u25B2</button>' +
      '<button class="btn sm icon" data-a="move" data-id="' + g.id + '" data-v="1" aria-label="Move down"' + (i < gs.length - 1 ? '' : ' disabled') + '>\u25BC</button></div></section>';
  });
  return h;
}
function gameFormHtml() {
  const f = C.gform, seg = (field, opts) => '<div class="seg">' + opts.map(o => '<button class="' + (f[field] === o[0] ? 'on' : '') + '" data-a="gf" data-f="' + field + '" data-v="' + o[0] + '">' + o[1] + '</button>').join('') + '</div>';
  let h = '<section class="card"><h2>' + (f.id ? 'Edit game' : 'Add a game') + '</h2>' +
    '<label for="gname">Name</label><input id="gname" type="text" maxlength="60" data-f="gname" value="' + esc(f.name) + '" placeholder="Candy Cane Hunt">' +
    '<label for="gdesc">How to play (optional, shown on the TV)</label><textarea id="gdesc" rows="2" maxlength="240" data-f="gdesc" placeholder="Find the most candy canes in 60 seconds">' + esc(f.desc) + '</textarea>' +
    '<label>How it\u2019s scored</label>' + seg('kind', [['place', 'Placings'], ['winner', 'Winner only'], ['score', 'Scores or times']]) +
    '<label>Played as</label>' + seg('mode', [['solo', 'Individuals'], ['team', 'Teams']]);
  if (f.kind === 'winner') h += '<label for="gwin">Points for the winner</label><input id="gwin" type="number" inputmode="numeric" data-f="gwin" value="' + esc(f.winPts) + '">';
  if (f.kind === 'score') h += '<label>Who wins</label>' + seg('dir', [['high', 'Highest number'], ['low', 'Lowest (times)']]) +
    '<label>Points from the numbers</label>' + seg('use', [['place', 'By placing'], ['add', 'Add the number itself']]);
  if (f.kind === 'place' || (f.kind === 'score' && f.use !== 'add')) h += '<label for="gpts">Points for 1st, 2nd, 3rd\u2026</label><input id="gpts" type="text" inputmode="numeric" data-f="gpts" value="' + esc(f.pts) + '" placeholder="5, 3, 1">' +
    '<p class="muted small">Separate with commas. Everyone after the last one gets 0.</p>';
  h += '<div class="inline"><button class="btn primary" data-a="savegame">' + (f.id ? 'Save' : 'Add game') + '</button><button class="btn" data-a="cancelgame">Cancel</button></div>' +
    (f.id ? '<button class="link danger" data-a="deletegame">Delete this game</button>' : '') + '</section>';
  return h;
}

/* ================= Players ================= */
function playersHtml() {
  const ps = players();
  let h = '<section class="card"><h2>Players <span class="muted">' + ps.length + '</span></h2>' +
    '<div class="inline"><input id="pname" type="text" maxlength="30" placeholder="Name, then Enter" autocomplete="off" enterkeyhint="done" aria-label="Player name"><button class="btn primary" data-a="addplayer">Add</button></div>' +
    '<p class="muted small">Add several at once with commas: Ann, Bob, Cat</p></section>';
  ps.forEach(p => {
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

/* ================= Board ================= */
function boardHtml() {
  const rows = SC.standings(P().players, C.entries), me = FB.uid();
  let h = '<section class="card"><h2>Leaderboard</h2><p class="muted small">Tap someone for a bonus or penalty (best sweater, cheating, good sport\u2026).</p>';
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
        (e.type === 'result' ? '<button class="btn sm" data-a="focus" data-id="' + e.gameId + '">Edit</button>' : '<button class="btn sm" data-a="undo" data-id="' + e.id + '">Delete</button>') + '</div>').join('') + '</section>';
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
  let h = '<section class="card"><h2>On the TV</h2><a class="btn primary" href="' + esc(tl) + '" target="_blank" rel="noopener">Open the TV screen</a>' +
    '<label>Show</label>' + seg('tvview', tv.view || 'auto', [['auto', 'Auto'], ['board', 'Leaderboard'], ['sleigh', 'Sleigh race']]) +
    '<p class="muted small">Auto switches between the leaderboard and the sleigh race between games.</p>' +
    '<button class="btn" data-a="showlast">Show the last results again</button></section>';
  h += '<section class="card finale"><h2>\u{1F3C6} The finale</h2>' + (fin < 0
    ? '<p class="muted small">At the end of the night: a drumroll, then 3rd, 2nd and the winner, one tap at a time.</p><button class="btn primary" data-a="finale" data-v="0">Start the finale</button>'
    : '<p>' + (fin === 0 ? 'Drumroll on the TV\u2026' : ['', '3rd place is showing.', '2nd place is showing.', 'The winner is showing! \u{1F389}'][fin]) + '</p>' +
      (fin < 3 ? '<button class="btn primary big" data-a="finale" data-v="' + (fin + 1) + '">' + finSteps[fin] + '</button>' : '') +
      '<button class="btn" data-a="finale" data-v="-1">End the finale</button>') + '</section>';
  h += '<section class="card"><h2>Options</h2>' +
    toggle('coal', o.coal, 'Lump of coal for last place', 'Just for fun. Turn off if anyone minds.') +
    toggle('sound', o.sound, 'Sound effects', 'Sleigh bells and a fanfare, from the TV screen.') +
    toggle('lite', o.lite, 'Lite mode', 'Less snow and confetti, if casting looks choppy.') +
    '<label for="ttl">Title on the TV</label><div class="inline"><input id="ttl" type="text" maxlength="60" value="' + esc(p.title) + '"><button class="btn sm" data-a="title">Save</button></div></section>';
  h += '<section class="card share"><h2>Add a scorekeeper</h2><p class="muted small">They scan this with their phone camera and can enter scores too. Only share it with people you trust to keep score.</p>' +
    (kl ? '<div class="qr">' + qrSvg(kl, 'Scorekeeper QR code') + '</div><div class="inline"><button class="btn sm" data-a="sharekeeper">Share link</button><button class="btn sm" data-a="copykeeper">Copy link</button></div>' : '<p>Loading\u2026</p>') + '</section>';
  h += '<section class="card share"><h2>TV link</h2><p class="muted small">Open this on the device that\u2019s showing the TV. Anyone with it can watch but not change scores.</p>' +
    '<div class="qr">' + qrSvg(tl, 'TV screen QR code') + '</div><p class="center">Party code <b class="code">' + esc(C.code) + '</b></p>' +
    '<div class="inline"><button class="btn sm" data-a="copytv">Copy link</button></div></section>';
  h += '<details class="card"><summary><h3>How to get it on the TV</h3></summary><ul class="tips">' +
    '<li><b>Laptop + Chromecast (best):</b> open the TV screen in Chrome, then \u22EE menu \u2192 Cast\u2026 \u2192 Sources \u2192 Cast tab, and pick the TV. Press F11 or the \u26F6 button for full screen.</li>' +
    '<li><b>Android phone:</b> open the TV screen, turn the phone sideways, turn on Do Not Disturb, then Quick Settings \u2192 Screen Cast (or Google Home \u2192 the TV \u2192 Cast my screen).</li>' +
    '<li><b>iPhone + AirPlay:</b> needs an Apple TV or an AirPlay TV. Open the TV screen in Safari, turn sideways, Do Not Disturb on, then Control Centre \u2192 Screen Mirroring.</li>' +
    '<li><b>HDMI:</b> plug the laptop in, open the TV screen on the TV\u2019s display, and press F11 for full screen.</li>' +
    '<li><b>Smart TV browser:</b> open the TV link, or go to the home page and type the party code.</li></ul></details>';
  return h;
}
const toggle = (k, on, title, sub) => '<button class="tog' + (on ? ' on' : '') + '" data-a="opt" data-v="' + k + '" role="switch" aria-checked="' + !!on + '"><span><b>' + title + '</b><small class="muted">' + sub + '</small></span><i></i></button>';

/* ================= actions ================= */
function onKey(e) {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'pname') { e.preventDefault(); addPlayers(); }
  else if (/^rn_/.test(e.target.id)) { e.preventDefault(); act('rename', { dataset: { id: e.target.id.slice(3) } }); }
}
function onInput(e) {
  const f = e.target.dataset.f; if (!f) return;
  if (f === 'score') { const g = game(C.focus || P().live); if (!g) return; const d = draftOf(g); d.scores = d.scores || {}; const v = e.target.value.trim(); if (v === '') delete d.scores[e.target.dataset.id]; else d.scores[e.target.dataset.id] = +v;
    const pv = root.querySelector('.preview'); if (pv) pv.innerHTML = previewHtml(g, d, SC.unitsOf(g, P().players)); }
  if (C.gform) { if (f === 'gname') C.gform.name = e.target.value; if (f === 'gdesc') C.gform.desc = e.target.value; if (f === 'gwin') C.gform.winPts = e.target.value; if (f === 'gpts') C.gform.pts = e.target.value; }
}
function onChange(e) { if (e.target.dataset.f === 'score') C.later = true; }
function onClick(e) {
  const sum = e.target.closest('summary');
  if (sum) { const d = sum.parentElement; setTimeout(() => { C.open = d.open ? d.dataset.open : null; }, 0); return; }
  const el = e.target.closest('[data-a]'); if (!el) return;
  act(el.dataset.a, el);
}

async function act(a, el) {
  const id = el.dataset.id, v = el.dataset.v, p = P();
  switch (a) {
    case 'tab': C.tab = v; C.gform = null; C.focus = null; sessionStorage.setItem('xg_tab_' + C.code, v); render(); window.scrollTo(0, 0); return;
    // players
    case 'addplayer': return addPlayers();
    case 'openp': case 'openb': C.open = C.open === (a === 'openp' ? 'p_' : 'b_') + id ? null : (a === 'openp' ? 'p_' : 'b_') + id; return render();
    case 'rename': { const n = (document.getElementById('rn_' + id).value || '').trim(); if (!n) return; if (dupName(n, id)) return toast(n + ' is already playing.', true); C.open = null; return save({ ['players.' + id + '.name']: n }); }
    case 'emoji': return save({ ['players.' + id + '.emoji']: v });
    case 'color': return save({ ['players.' + id + '.color']: v });
    case 'removeplayer': if (confirm('Remove ' + pname(id) + '? Their points stop counting.')) { C.open = null; save({ ['players.' + id + '.gone']: true }); } return;
    case 'merge': return mergePlayers(id, document.getElementById('mg_' + id).value);
    // games
    case 'newgame': C.tab = 'games'; C.focus = null; C.gform = { name: '', desc: '', kind: 'place', mode: 'solo', pts: SC.DEFAULT_PTS.join(', '), winPts: 5, dir: 'high', use: 'place' }; render(); window.scrollTo(0, 0); setTimeout(() => { const n = document.getElementById('gname'); if (n) n.focus(); }, 50); return;
    case 'editgame': { const g = game(id); C.tab = 'games'; C.gform = { id: id, name: g.name, desc: g.desc || '', kind: g.kind || 'place', mode: g.mode || 'solo', pts: (g.pts || SC.DEFAULT_PTS).join(', '), winPts: g.winPts == null ? 5 : g.winPts, dir: g.dir || 'high', use: g.use || 'place' }; render(); window.scrollTo(0, 0); return; }
    case 'gf': C.gform[el.dataset.f] = v; return render();
    case 'cancelgame': C.gform = null; return render();
    case 'savegame': return saveGame();
    case 'deletegame': if (confirm('Delete ' + C.gform.name + '? Its results are removed too.')) { const gid = C.gform.id; C.gform = null; if (resultOf(gid)) FB.removeEntry(C.code, 'r_' + gid); save(Object.assign({ ['games.' + gid + '.gone']: true }, p.live === gid ? { live: null } : {})); } return;
    case 'move': return moveGame(id, +v);
    case 'skip': return save({ ['games.' + id + '.status']: 'skip' });
    case 'unskip': return save({ ['games.' + id + '.status']: 'todo' });
    case 'startgame': {
      const ch = { live: id, ['games.' + id + '.status']: 'live', 'tv.show': null };
      if (p.live && p.live !== id && game(p.live) && game(p.live).status === 'live') ch['games.' + p.live + '.status'] = 'todo';
      C.tab = 'now'; C.focus = null; C.tie = false; sessionStorage.setItem('xg_tab_' + C.code, 'now'); render(); window.scrollTo(0, 0);
      return save(ch);
    }
    case 'stopgame': return save({ live: null, ['games.' + id + '.status']: 'todo' });
    case 'focus': C.focus = id; C.tab = 'now'; C.tie = false; render(); window.scrollTo(0, 0); return;
    case 'unfocus': C.focus = null; return render();
    // who's in, teams, heats
    case 'toggleplayer': case 'everyone': {
      const g = game(C.focus || p.live); if (!g) return;
      let ins = a === 'everyone' ? [] : SC.gamePlayers(g, p.players).map(x => x.id);
      if (a === 'toggleplayer') ins = ins.indexOf(id) !== -1 ? ins.filter(x => x !== id) : ins.concat(id);
      if (ins.length === players().length) ins = [];
      return save({ ['games.' + g.id + '.in']: ins });
    }
    case 'randteams': {
      const g = game(C.focus || p.live), n = +v; C.teamN = n;
      if ((g.teams || []).length && !confirm('Make new random teams? The current teams are replaced.')) return;
      return save({ ['games.' + g.id + '.teams']: SC.randomTeams(SC.gamePlayers(g, p.players).map(x => x.id), n), ['games.' + g.id + '.heats']: [] });
    }
    case 'moveplayer': {
      const g = game(C.focus || p.live), teams = JSON.parse(JSON.stringify(g.teams || [])); if (!teams.length) return;
      let from = teams.findIndex(t => (t.members || []).indexOf(id) !== -1);
      if (from !== -1) teams[from].members = teams[from].members.filter(x => x !== id);
      teams[(from + 1) % teams.length].members.push(id);
      return save({ ['games.' + g.id + '.teams']: teams });
    }
    case 'renameteam': {
      const g = game(C.focus || p.live), teams = JSON.parse(JSON.stringify(g.teams || [])), n = prompt('Team name', teams[+v].name);
      if (!n || !n.trim()) return; teams[+v].name = n.trim().slice(0, 30); return save({ ['games.' + g.id + '.teams']: teams });
    }
    case 'addteam': { const g = game(C.focus || p.live), teams = (g.teams || []).concat({ id: SC.newId('t'), name: 'Team ' + ((g.teams || []).length + 1), members: [] }); return save({ ['games.' + g.id + '.teams']: teams }); }
    case 'makeheats': { const g = game(C.focus || p.live), units = SC.unitsOf(g, p.players); if (units.length < 3) return toast('Heats need at least 3 ' + (g.mode === 'team' ? 'teams' : 'players') + '.', true); return save({ ['games.' + g.id + '.heats']: SC.makeHeats(units.map(u => u.id), +v).map(x => ({ u: x })), ['games.' + g.id + '.heat']: 0 }); }
    case 'heat': { const g = game(C.focus || p.live); return save({ ['games.' + g.id + '.heat']: Math.max(0, Math.min((g.heats || []).length - 1, (g.heat || 0) + +v)) }); }
    case 'clearheats': { const g = game(C.focus || p.live); return save({ ['games.' + g.id + '.heats']: [], ['games.' + g.id + '.heat']: 0 }); }
    // results
    case 'tie': C.tie = !C.tie; return render();
    case 'place': {
      const g = game(C.focus || p.live), d = draftOf(g), pl = d.places = d.places || {};
      if (pl[id]) { delete pl[id]; d.places = renumber(pl); }
      else { const vals = Object.values(pl), n = vals.length; pl[id] = C.tie && n ? Math.max.apply(null, vals) : n + 1; C.tie = false; }
      return render();
    }
    case 'win': { const g = game(C.focus || p.live), d = draftOf(g), w = d.winners = d.winners || []; d.winners = w.indexOf(id) !== -1 ? w.filter(x => x !== id) : w.concat(id); return render(); }
    case 'cleardraft': C.draft[id] = {}; C.tie = false; return render();
    case 'saveresult': return saveResult(id);
    case 'clearresult':
      if (!confirm('Remove the results of ' + game(id).name + '? Their points come off the board.')) return;
      FB.removeEntry(C.code, 'r_' + id); delete C.draft[id]; C.focus = null;
      return save({ ['games.' + id + '.status']: 'todo' });
    // board
    case 'bonus': {
      const note = (document.getElementById('bn_' + id) || {}).value || '', n = +v;
      FB.saveEntry(C.code, SC.newId('b'), { type: 'bonus', awards: { [id]: n }, note: note.trim().slice(0, 40) }).catch(err => toast('Couldn\u2019t save: ' + err.code, true));
      save({ 'tv.show': { type: 'bonus', pid: id, n: n, note: note.trim().slice(0, 40), t: Date.now() } });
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
  if (skipped.length) toast(skipped.join(', ') + (skipped.length > 1 ? ' are' : ' is') + ' already playing.', true);
  if (Object.keys(ch).length) save(ch);
  inp.focus();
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
  });
  C.open = null; save(ch); toast('Merged');
}
function saveGame() {
  const f = C.gform, name = (document.getElementById('gname').value || '').trim();
  if (!name) return toast('Give the game a name.', true);
  const pts = String(f.pts || '').split(/[,\s]+/).filter(Boolean).map(Number).filter(n => isFinite(n)).slice(0, 20);
  const g = { name: name.slice(0, 60), desc: (f.desc || '').trim().slice(0, 240), kind: f.kind, mode: f.mode, pts: pts.length ? pts : SC.DEFAULT_PTS, winPts: +f.winPts || 5, dir: f.dir, use: f.use };
  const ch = {};
  if (f.id) Object.keys(g).forEach(k => { ch['games.' + f.id + '.' + k] = g[k]; });
  else { const id = SC.newId('g'); ch['games.' + id] = Object.assign({ id: id, status: 'todo', order: games().reduce((m, x) => Math.max(m, x.order || 0), 0) + 1, in: [], teams: [], heats: [], heat: 0 }, g); }
  C.gform = null; save(ch); toast(f.id ? 'Saved' : name + ' added'); render();
}
function moveGame(id, dir) {
  const gs = games(), i = gs.findIndex(g => g.id === id), j = i + dir;
  if (j < 0 || j >= gs.length) return;
  save({ ['games.' + gs[i].id + '.order']: gs[j].order || j, ['games.' + gs[j].id + '.order']: gs[i].order || i });
}
function saveResult(gid) {
  const g = game(gid), units = SC.unitsOf(g, P().players), raw = JSON.parse(JSON.stringify(draftOf(g))), aw = SC.awardsFor(g, raw, units);
  if (!Object.keys(aw).length && !confirm('Nobody gets points from this. Save anyway?')) return;
  const prev = resultOf(gid), first = !prev;
  FB.saveEntry(C.code, 'r_' + gid, { type: 'result', gameId: gid, raw: raw, awards: aw, t: prev ? prev.t : Date.now(), saved: Date.now(), units: units.map(u => ({ id: u.id, name: u.name, team: !!u.team, members: u.members })) })
    .catch(e => toast('Couldn\u2019t save: ' + (e.code || e.message), true));
  const ch = { ['games.' + gid + '.status']: 'done' };
  if (P().live === gid) ch.live = null;
  if (first) ch['tv.show'] = { type: 'result', gameId: gid, t: Date.now() };
  save(ch);
  delete C.draft[gid]; C.focus = null; C.tie = false;
  toast(first ? 'Saved! Results are on the TV' : 'Results updated');
  render(); window.scrollTo(0, 0);
}
