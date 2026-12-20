// Scoring: pure functions with no Firebase or page code, so they can be tested on their own (tests/score.test.mjs).
//
// A game is scored one of three ways (game.kind):
//   'place'  - placings: 1st, 2nd, 3rd... get game.pts[0], pts[1], pts[2]... Ties share a place and its points.
//   'winner' - one or more winners each get game.winPts.
//   'score'  - each player or team gets a number (points, a count, a time). game.dir says whether high or low wins;
//              game.use is 'place' (rank by the numbers, then score by placings) or 'add' (add the number itself).
// In a team game (game.mode === 'team') the "units" are teams and every member gets the team's points.

export const KINDS = {
  place: 'Placings (1st, 2nd, 3rd\u2026)',
  winner: 'Winner only',
  score: 'Scores or times'
};
export const DEFAULT_PTS = [5, 3, 1];
export const COLORS = ['#e63946', '#2a9d8f', '#f4a261', '#457b9d', '#e9c46a', '#8ab17d', '#b5838d', '#6d597a', '#f28482', '#43aa8b',
  '#f9844a', '#277da1', '#c1121f', '#90be6d', '#9b5de5', '#00bbf9', '#f15bb5', '#fee440', '#00f5d4', '#ff8fab'];
export const EMOJIS = ['\u{1F385}', '\u{1F936}', '\u{1F98C}', '\u26C4', '\u{1F384}', '\u{1F381}', '\u2B50', '\u{1F36A}', '\u{1F514}', '\u2744\uFE0F',
  '\u{1F9E6}', '\u{1F36D}', '\u{1F95B}', '\u{1F9DD}', '\u{1F43B}\u200D\u2744\uFE0F', '\u{1F427}', '\u{1F56F}\uFE0F', '\u{1F3BF}', '\u{1F9E3}', '\u{1F370}'];

const num = v => (typeof v === 'number' && isFinite(v) ? v : null);

/** Players sorted in the order they were added. */
export function playerList(players) {
  return Object.values(players || {}).filter(p => p && !p.gone).sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.name).localeCompare(b.name));
}
/** Games in lineup order. */
export function gameList(games) {
  return Object.values(games || {}).filter(g => g && !g.gone).sort((a, b) => (a.order || 0) - (b.order || 0));
}
/** Who is playing a game: its chosen players, or everyone when none were chosen. */
export function gamePlayers(game, players) {
  const all = playerList(players);
  if (!game || !Array.isArray(game.in) || !game.in.length) return all;
  return all.filter(p => game.in.indexOf(p.id) !== -1);
}
/** What gets a result in a game: each player, or each team (with its members). */
export function unitsOf(game, players) {
  const ps = gamePlayers(game, players), byId = {};
  ps.forEach(p => { byId[p.id] = p; });
  if (game && game.mode === 'team') {
    return (game.teams || []).map(t => ({ id: t.id, name: t.name, team: true, members: (t.members || []).filter(id => byId[id]) }))
      .filter(t => t.members.length);
  }
  return ps.map(p => ({ id: p.id, name: p.name, team: false, members: [p.id] }));
}

/** Ranks numbers into places, ties sharing a place (1, 1, 3). dir 'high': highest is 1st; 'low': lowest is 1st. */
export function placesFromScores(scores, dir) {
  const ids = Object.keys(scores || {}).filter(id => num(scores[id]) !== null);
  ids.sort((a, b) => (dir === 'low' ? scores[a] - scores[b] : scores[b] - scores[a]));
  const out = {};
  ids.forEach((id, i) => { out[id] = i && scores[id] === scores[ids[i - 1]] ? out[ids[i - 1]] : i + 1; });
  return out;
}
/** Points for a place (1-based) from a game's placing points. */
export function ptsForPlace(game, place) {
  const pts = Array.isArray(game.pts) && game.pts.length ? game.pts : DEFAULT_PTS;
  return place >= 1 ? +(pts[place - 1] || 0) : 0;
}

/**
 * The points a result gives each unit (player or team).
 * raw: { places: {unitId: place} } | { winners: [unitId] } | { scores: {unitId: number} }
 */
export function unitPoints(game, raw) {
  raw = raw || {};
  const out = {};
  if (game.kind === 'winner') {
    (raw.winners || []).forEach(id => { out[id] = +(game.winPts == null ? 5 : game.winPts); });
  } else if (game.kind === 'score') {
    const sc = raw.scores || {};
    if (game.use === 'add') Object.keys(sc).forEach(id => { if (num(sc[id]) !== null) out[id] = Math.round(sc[id] * 100) / 100; });
    else { const pl = placesFromScores(sc, game.dir); Object.keys(pl).forEach(id => { const p = ptsForPlace(game, pl[id]); if (p) out[id] = p; }); }
  } else {
    const pl = raw.places || {};
    Object.keys(pl).forEach(id => { const p = ptsForPlace(game, +pl[id]); if (p) out[id] = p; });
  }
  return out;
}
/** The places a result shows on the results screen (null for winner-only games). */
export function resultPlaces(game, raw) {
  raw = raw || {};
  if (game.kind === 'winner') return null;
  if (game.kind === 'score') return placesFromScores(raw.scores || {}, game.dir);
  const out = {};
  Object.keys(raw.places || {}).forEach(id => { if (+raw.places[id] >= 1) out[id] = +raw.places[id]; });
  return out;
}
/** Points per player for a result: each team's points go to every member. */
export function awardsFor(game, raw, units) {
  const up = unitPoints(game, raw), out = {};
  (units || []).forEach(u => { if (up[u.id]) u.members.forEach(pid => { out[pid] = (out[pid] || 0) + up[u.id]; }); });
  return out;
}

/**
 * Standings: every player with their total, ranked (ties share a rank), highest first.
 * entries: [{ awards: {playerId: points} }]
 */
export function standings(players, entries) {
  const tot = {};
  (entries || []).forEach(e => { Object.keys((e && e.awards) || {}).forEach(pid => { tot[pid] = (tot[pid] || 0) + (+e.awards[pid] || 0); }); });
  const rows = playerList(players).map(p => ({ id: p.id, name: p.name, color: p.color, emoji: p.emoji, total: Math.round((tot[p.id] || 0) * 100) / 100 }));
  rows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i && r.total === rows[i - 1].total ? rows[i - 1].rank : i + 1; });
  return rows;
}

/** Shuffles a copy of a list. rng is Math.random unless a test passes its own. */
export function shuffle(list, rng) {
  const a = list.slice(), r = rng || Math.random;
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** Splits players into n teams as evenly as possible, at random. */
export function randomTeams(playerIds, n, rng) {
  n = Math.max(2, Math.min(n, playerIds.length || 2));
  const teams = [];
  for (let i = 0; i < n; i++) teams.push({ id: 't' + (i + 1), name: 'Team ' + (i + 1), members: [] });
  shuffle(playerIds, rng).forEach((id, i) => teams[i % n].members.push(id));
  return teams;
}
/** Groups players or teams into heats of a given size, at random. A short last heat is merged rather than left with one. */
export function makeHeats(unitIds, size, rng) {
  size = Math.max(2, size | 0);
  const s = shuffle(unitIds, rng), heats = [];
  for (let i = 0; i < s.length; i += size) heats.push(s.slice(i, i + size));
  if (heats.length > 1 && heats[heats.length - 1].length === 1) heats[heats.length - 2].push(heats.pop()[0]);
  return heats;
}
/** A short id that's unique enough for one party. */
export function newId(prefix) { return (prefix || '') + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6); }
