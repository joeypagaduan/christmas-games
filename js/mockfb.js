// Demo mode (open the app with ?demo): the same functions as fb.js, but everything stays in this browser.
// Tabs on the same computer still sync (the scorekeeper tab and the TV tab), through localStorage.
// Used for trying the app out and for testing; it never touches Firebase.
import * as SC from './score.js';

export const ready = Promise.resolve('demo-me');
export const uid = () => 'demo-me';
const KEY = code => 'xg_demo_' + code;
const load = code => { try { return JSON.parse(localStorage.getItem(KEY(code))); } catch (e) { return null; } };
const listeners = new Set();
function store(code, data) { localStorage.setItem(KEY(code), JSON.stringify(data)); listeners.forEach(f => f(code)); }
window.addEventListener('storage', e => { if (e.key && e.key.indexOf('xg_demo_') === 0) listeners.forEach(f => f(e.key.slice(8))); });

export async function createParty(title) {
  const code = 'DEMO' + Math.floor(Math.random() * 9 + 1);
  store(code, { party: { title: title, owner: 'demo-me', players: {}, games: {}, live: null, tv: { view: 'auto', show: null, finale: -1 }, opts: { coal: true, sound: true, lite: false } }, entries: {} });
  return { code: code, key: 'demokey123' };
}
export async function joinParty() {}
export async function isKeeper() { return true; }
export async function getKey() { return 'demokey123'; }

export function watchParty(code, cb) {
  const f = c => { if (c === code) { const d = load(code); cb(d ? Object.assign({ code: code }, d.party) : null, {}); } };
  listeners.add(f); setTimeout(() => f(code), 0);
  return () => listeners.delete(f);
}
export function watchEntries(code, cb) {
  const f = c => { if (c === code) { const d = load(code) || { entries: {} }; cb(Object.keys(d.entries || {}).map(id => Object.assign({ id: id }, d.entries[id])).sort((a, b) => (a.t || 0) - (b.t || 0))); } };
  listeners.add(f); setTimeout(() => f(code), 0);
  return () => listeners.delete(f);
}
export async function patch(code, changes) {
  const d = load(code);
  Object.keys(changes).forEach(path => {
    const keys = path.split('.'), last = keys.pop();
    let o = d.party;
    keys.forEach(k => { if (typeof o[k] !== 'object' || o[k] === null) o[k] = {}; o = o[k]; });
    if (changes[path] === undefined) delete o[last]; else o[last] = JSON.parse(JSON.stringify(changes[path]));
  });
  store(code, d);
}
export async function saveEntry(code, id, data) {
  const d = load(code); d.entries = d.entries || {};
  d.entries[id] = Object.assign({ by: 'demo-me', t: Date.now() }, JSON.parse(JSON.stringify(data)));
  store(code, d);
}
export async function removeEntry(code, id) { const d = load(code); delete d.entries[id]; store(code, d); }

/** Fills a demo party with players, games and a few results, to see what a party in full swing looks like. */
export async function seed(code, nPlayers) {
  const names = ['Holly', 'Nick', 'Uncle Rick', 'Grandma Jo', 'Sam', 'Priya', 'Lucas', 'Aunt Dee', 'Marco', 'Tess', 'Ben', 'Hana', 'Owen', 'Lily', 'Max', 'Zoe', 'Theo', 'Ivy'].slice(0, nPlayers || 14);
  const ch = {};
  names.forEach((n, i) => { const id = 'p' + i; ch['players.' + id] = { id: id, name: n, color: SC.COLORS[i % SC.COLORS.length], emoji: SC.EMOJIS[i % SC.EMOJIS.length], order: i }; });
  const gs = [
    ['Candy Cane Hunt', 'Find the most candy canes hidden around the house in 2 minutes.', 'score', 'solo'],
    ['Pin the Nose on Rudolph', 'Blindfolded, spun three times. Closest to the nose wins.', 'place', 'solo'],
    ['Wrap the Elf', 'Teams wrap one person in toilet paper. Best snowman wins.', 'winner', 'team'],
    ['Ornament Relay', 'Carry an ornament on a spoon to the tree and back.', 'place', 'team'],
    ['Christmas Movie Trivia', 'Ten questions. One point each.', 'score', 'solo'],
    ['Cookie Face', 'Move a cookie from your forehead to your mouth, no hands.', 'place', 'solo']
  ];
  gs.forEach((g, i) => { const id = 'g' + i; ch['games.' + id] = { id: id, name: g[0], desc: g[1], kind: g[2], mode: g[3], pts: [5, 3, 1], winPts: 5, dir: 'high', use: g[0].indexOf('Trivia') !== -1 ? 'add' : 'place', status: i < 3 ? 'done' : 'todo', order: i + 1, in: [], teams: [], heats: [], heat: 0 }; });
  await patch(code, ch);
  const d = load(code), P = d.party.players;
  const rnd = (i, k) => ((i * 7919 + k * 104729) % 97) / 97;
  const g0 = d.party.games.g0, u0 = SC.unitsOf(g0, P), raw0 = { scores: {} }; u0.forEach((u, i) => { raw0.scores[u.id] = Math.floor(rnd(i, 1) * 12); });
  await patch(code, { 'games.g0.sc': raw0.scores, 'games.g0.unit': 'canes' });
  await saveEntry(code, 'r_g0', { type: 'result', gameId: 'g0', raw: raw0, awards: SC.awardsFor(g0, raw0, u0), t: Date.now() - 3000, units: u0 });
  const g1 = d.party.games.g1, u1 = SC.unitsOf(g1, P), raw1 = { places: {} }; [3, 7, 1, 10].forEach((i, k) => { raw1.places[u1[i].id] = k + 1; });
  await saveEntry(code, 'r_g1', { type: 'result', gameId: 'g1', raw: raw1, awards: SC.awardsFor(g1, raw1, u1), t: Date.now() - 2000, units: u1 });
  const teams = SC.randomTeams(names.map((n, i) => 'p' + i), 3, () => 0.42);
  teams[0].name = 'The Elves'; teams[1].name = 'Team Reindeer'; teams[2].name = 'Snow Angels';
  await patch(code, { 'games.g2.teams': teams });
  const d2 = load(code), g2 = d2.party.games.g2, u2 = SC.unitsOf(g2, d2.party.players), raw2 = { winners: ['t2'] };
  await saveEntry(code, 'r_g2', { type: 'result', gameId: 'g2', raw: raw2, awards: SC.awardsFor(g2, raw2, u2), t: Date.now() - 1000, units: u2 });
  await saveEntry(code, 'b1', { type: 'bonus', awards: { p5: 2 }, note: 'Best sweater', t: Date.now() });
}
