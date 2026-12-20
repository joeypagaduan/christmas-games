// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/score.js';

const players = {
  a: { id: 'a', name: 'Ann', order: 1 }, b: { id: 'b', name: 'Bob', order: 2 },
  c: { id: 'c', name: 'Cat', order: 3 }, d: { id: 'd', name: 'Dan', order: 4 }, x: { id: 'x', name: 'Gone', order: 5, gone: true }
};
const seq = vals => { let i = 0; return () => vals[i++ % vals.length]; };

test('players and games in order, removed ones hidden', () => {
  assert.deepEqual(S.playerList(players).map(p => p.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(S.gameList({ g2: { id: 'g2', order: 2 }, g1: { id: 'g1', order: 1 }, g3: { id: 'g3', order: 0, gone: true } }).map(g => g.id), ['g1', 'g2']);
});

test('everyone plays unless some are chosen', () => {
  assert.equal(S.gamePlayers({}, players).length, 4);
  assert.deepEqual(S.gamePlayers({ in: ['b', 'd'] }, players).map(p => p.id), ['b', 'd']);
});

test('placings: points by place, ties share', () => {
  const g = { kind: 'place', pts: [5, 3, 1] };
  assert.deepEqual(S.unitPoints(g, { places: { a: 1, b: 2, c: 2, d: 4 } }), { a: 5, b: 3, c: 3 });
  assert.deepEqual(S.unitPoints({ kind: 'place' }, { places: { a: 1 } }), { a: 5 }, 'default points');
});

test('winner only', () => {
  assert.deepEqual(S.unitPoints({ kind: 'winner', winPts: 4 }, { winners: ['a', 'c'] }), { a: 4, c: 4 });
  assert.deepEqual(S.unitPoints({ kind: 'winner' }, { winners: ['b'] }), { b: 5 });
});

test('scores: ranked high or low, or added', () => {
  const sc = { scores: { a: 10, b: 30, c: 30, d: 5 } };
  assert.deepEqual(S.placesFromScores(sc.scores, 'high'), { b: 1, c: 1, a: 3, d: 4 });
  assert.deepEqual(S.unitPoints({ kind: 'score', dir: 'high', pts: [5, 3, 1] }, sc), { b: 5, c: 5, a: 1 });
  assert.deepEqual(S.unitPoints({ kind: 'score', dir: 'low', pts: [5, 3, 1] }, { scores: { a: 12.5, b: 9.1, c: 20 } }), { b: 5, a: 3, c: 1 });
  assert.deepEqual(S.unitPoints({ kind: 'score', use: 'add' }, { scores: { a: 7, b: 0, c: null } }), { a: 7, b: 0 });
});

test('teams: every member gets the team points', () => {
  const g = { kind: 'place', mode: 'team', pts: [10, 4], teams: [{ id: 't1', name: 'Elves', members: ['a', 'b'] }, { id: 't2', name: 'Reindeer', members: ['c', 'd', 'x'] }] };
  const units = S.unitsOf(g, players);
  assert.deepEqual(units.map(u => u.members), [['a', 'b'], ['c', 'd']], 'removed players drop out of teams');
  assert.deepEqual(S.awardsFor(g, { places: { t2: 1, t1: 2 } }, units), { c: 10, d: 10, a: 4, b: 4 });
});

test('standings: totals, ties share a rank, sorted', () => {
  const rows = S.standings(players, [{ awards: { a: 5, b: 3 } }, { awards: { b: 2, c: 5 } }, { awards: { d: -1 } }]);
  assert.deepEqual(rows.map(r => [r.name, r.total, r.rank]), [['Ann', 5, 1], ['Bob', 5, 1], ['Cat', 5, 1], ['Dan', -1, 4]]);
});

test('random teams are even and use everyone', () => {
  const t = S.randomTeams(['a', 'b', 'c', 'd', 'e'], 2, seq([0.1, 0.7, 0.3, 0.9]));
  assert.equal(t.length, 2);
  assert.deepEqual(t.map(x => x.members.length).sort(), [2, 3]);
  assert.deepEqual(t.flatMap(x => x.members).sort(), ['a', 'b', 'c', 'd', 'e']);
});

test('heats never leave someone alone', () => {
  const h = S.makeHeats(['a', 'b', 'c', 'd', 'e'], 2, seq([0.5]));
  assert.deepEqual(h.map(x => x.length), [2, 3]);
  assert.deepEqual(S.makeHeats(['a', 'b', 'c', 'd'], 2).map(x => x.length), [2, 2]);
});
