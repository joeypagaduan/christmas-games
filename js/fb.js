// Firebase: anonymous sign-in and the party's data. Firestore keeps a copy on each device, so the app keeps working
// through wifi drop-outs and sends any changes once the connection is back.
//
//   parties/{code}                 the party: title, players, games, what's live, what the TV shows, options
//   parties/{code}/entries/{id}    results ('r_' + game id, one per game) and bonuses or penalties, each with its points
//   parties/{code}/keepers/{uid}   scorekeepers (joined with the party's key)
//   parties/{code}/secret/key      the key in the scorekeeper link; only scorekeepers can read it
import { FB_VERSION, firebaseConfig } from './config.js';

const base = 'https://www.gstatic.com/firebasejs/' + FB_VERSION + '/';
const { initializeApp } = await import(base + 'firebase-app.js');
const { getAuth, signInAnonymously, onAuthStateChanged } = await import(base + 'firebase-auth.js');
const F = await import(base + 'firebase-firestore.js');

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
let db;
try { db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); }
catch (e) { db = F.getFirestore(app); } // private browsing or an old browser: works, just without the offline copy

/** Signs in anonymously (once per browser) and resolves with the user id. */
export const ready = new Promise((resolve, reject) => {
  const off = onAuthStateChanged(auth, u => { if (u) { off(); resolve(u.uid); } });
  signInAnonymously(auth).catch(err => { if (!auth.currentUser) reject(err); });
});
export const uid = () => auth.currentUser && auth.currentUser.uid;

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rand = n => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => CODE_CHARS[x % CODE_CHARS.length]).join('');
const party = code => F.doc(db, 'parties', code);

/** Makes a new party, with you as its first scorekeeper. Resolves with its code and scorekeeper key. */
export async function createParty(title) {
  const me = await ready;
  for (let tries = 0; tries < 5; tries++) {
    const code = rand(5), key = rand(10), b = F.writeBatch(db);
    b.set(party(code), {
      title: title, owner: me, createdAt: F.serverTimestamp(), players: {}, games: {}, live: null,
      tv: { view: 'auto', show: null, finale: -1 }, opts: { coal: true, sound: true, lite: false }
    });
    b.set(F.doc(db, 'parties', code, 'secret', 'key'), { k: key });
    b.set(F.doc(db, 'parties', code, 'keepers', me), { k: key, t: Date.now() });
    try { await b.commit(); return { code: code, key: key }; }
    catch (e) { if (e.code !== 'permission-denied') throw e; } // that code is taken: try another
  }
  throw new Error('Couldn\u2019t make a party code. Try again.');
}
/** Joins a party as a scorekeeper with the key from its link. */
export async function joinParty(code, key) {
  const me = await ready;
  await F.setDoc(F.doc(db, 'parties', code, 'keepers', me), { k: key, t: Date.now() });
}
export async function isKeeper(code) {
  const me = await ready;
  try { return (await F.getDoc(F.doc(db, 'parties', code, 'keepers', me))).exists(); } catch (e) { return false; }
}
export async function getKey(code) {
  try { const s = await F.getDoc(F.doc(db, 'parties', code, 'secret', 'key')); return s.exists() ? s.data().k : ''; } catch (e) { return ''; }
}

/** Calls back with the party (or null if there's none) every time it changes, or its sync state does. Returns a function that stops watching. */
export function watchParty(code, cb, onErr) {
  // the second argument says whether there are changes on this device still waiting to send
  return F.onSnapshot(party(code), { includeMetadataChanges: true },
    s => cb(s.exists() ? Object.assign({ code: code }, s.data()) : null, { pending: s.metadata.hasPendingWrites, cache: s.metadata.fromCache }), onErr || (() => {}));
}
/** Calls back with every result and bonus, oldest first, every time one changes. */
export function watchEntries(code, cb, onErr) {
  return F.onSnapshot(F.collection(db, 'parties', code, 'entries'), s => {
    const list = s.docs.map(d => Object.assign({ id: d.id }, d.data()));
    list.sort((a, b) => (a.t || 0) - (b.t || 0));
    cb(list);
  }, onErr || (() => {}));
}

/**
 * Changes parts of the party. Keys can be dotted paths ('players.p123', 'games.g1.status'), so two scorekeepers
 * changing different players or games at the same time don't overwrite each other. A value of undefined deletes the field.
 * Doesn't wait for the server: it's saved on this device straight away and sent when there's a connection.
 */
export function patch(code, changes) {
  const out = {};
  Object.keys(changes).forEach(k => { out[k] = changes[k] === undefined ? F.deleteField() : changes[k]; });
  return F.updateDoc(party(code), out).catch(e => { console.error(e); throw e; });
}
export function saveEntry(code, id, data) {
  return F.setDoc(F.doc(db, 'parties', code, 'entries', id), Object.assign({ by: uid(), t: Date.now() }, data));
}
export function removeEntry(code, id) { return F.deleteDoc(F.doc(db, 'parties', code, 'entries', id)); }
