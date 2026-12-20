// Which screen to show, from the address:
//   (nothing)          home: start a party, or open one from this device
//   #/p/CODE[/page]    the scorekeeper screens: the party's home, or players, games, game/ID, board, tv
//   #/join/CODE/KEY    the scorekeeper link: joins, then goes to #/p/CODE
//   #/tv/CODE          the TV screen (anyone can watch; no key needed)
import { esc, toast, recentParties, rememberParty } from './util.js';
import { DEFAULT_TITLE } from './config.js';

const app = document.getElementById('app');
let FB, stop = null, cur = null; // cur: the scorekeeper screens while they're open, so moving between their pages doesn't reload them

// ?demo: everything stays on this device, with nothing sent to Firebase (for trying it out)
const DEMO = new URLSearchParams(location.search).has('demo');
async function loadFb() {
  if (!FB) FB = await import(DEMO ? './mockfb.js' : './fb.js');
  await FB.ready;
  return FB;
}

async function route() {
  const bits = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (cur && bits[0] === 'p' && (bits[1] || '').toUpperCase() === cur.code) { cur.mod.nav(bits.slice(2)); return; }
  cur = null;
  if (stop) { stop(); stop = null; }
  document.body.className = '';
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  try {
    if (parts[0] === 'join' && parts[1] && parts[2]) {
      app.innerHTML = '<p class="loading">Joining as a scorekeeper…</p>';
      const fb = await loadFb();
      try { await fb.joinParty(parts[1].toUpperCase(), parts[2]); }
      catch (e) { app.innerHTML = page('<h1>That link didn\u2019t work</h1><p>Ask for the scorekeeper QR code again, or check the link was copied in full.</p><a class="btn" href="#">Home</a>'); return; }
      location.replace('#/p/' + parts[1].toUpperCase());
      return;
    }
    if (parts[0] === 'tv' && parts[1]) {
      const [fb, TV] = await Promise.all([loadFb(), import('./tv.js')]);
      stop = TV.start(app, fb, parts[1].toUpperCase());
      return;
    }
    if (parts[0] === 'p' && parts[1]) {
      const [fb, C] = await Promise.all([loadFb(), import('./control.js')]);
      stop = await C.start(app, fb, parts[1].toUpperCase(), parts.slice(2));
      cur = { code: parts[1].toUpperCase(), mod: C };
      return;
    }
    home();
  } catch (e) {
    console.error(e);
    app.innerHTML = page('<h1>Couldn\u2019t connect</h1><p>' + esc(e.message || e) + '</p><p>Check the wifi, then <a href="" onclick="location.reload();return false">try again</a>.</p>');
  }
}

const page = inner => '<main class="home">' + inner + '</main>';

function home() {
  const recent = recentParties();
  app.innerHTML = page(
    '<div class="hero"><span class="hero-ic" aria-hidden="true">\u{1F384}</span><h1 class="festive">Christmas Games</h1><p>Scores and a leaderboard for the TV.</p></div>' +
    (DEMO ? '<section class="card demo"><b>Demo mode.</b> Nothing leaves this device, so other phones can\u2019t join. <button class="link" id="seed">Make a sample party</button> \u00B7 <a href="' + location.pathname + '">Leave demo mode</a></section>' : '') +
    '<section class="card"><h2>Start a party</h2><label for="ptitle">Title on the TV</label>' +
    '<input id="ptitle" type="text" maxlength="60" value="' + esc(DEFAULT_TITLE) + '">' +
    '<button class="btn primary" id="newparty">Start a new party</button></section>' +
    (recent.length ? '<section class="card"><h2>Your parties</h2>' + recent.map(p =>
      '<a class="row-link" href="#/p/' + esc(p.code) + '"><b>' + esc(p.title) + '</b><span class="muted">' + esc(p.code) + '</span></a>').join('') + '</section>' : '') +
    '<section class="card"><h2>Watch a party on this screen</h2><p class="muted">For the TV: enter the party code shown on a scorekeeper\u2019s phone.</p>' +
    '<div class="inline"><input id="tvcode" type="text" maxlength="5" autocapitalize="characters" autocomplete="off" placeholder="Code" aria-label="Party code"><button class="btn" id="watch">Show the TV screen</button></div></section>');
  document.getElementById('newparty').onclick = async e => {
    const title = document.getElementById('ptitle').value.trim() || DEFAULT_TITLE;
    e.target.disabled = true; e.target.textContent = 'Starting…';
    try {
      const fb = await loadFb(), p = await fb.createParty(title);
      rememberParty(p.code, title);
      location.hash = '#/p/' + p.code;
    } catch (err) { console.error(err); toast('Couldn\u2019t start the party: ' + (err.code || err.message), true); e.target.disabled = false; e.target.textContent = 'Start a new party'; }
  };
  const sd = document.getElementById('seed');
  if (sd) sd.onclick = async () => { const fb = await loadFb(), p = await fb.createParty(DEFAULT_TITLE); await fb.seed(p.code); rememberParty(p.code, DEFAULT_TITLE); location.hash = '#/p/' + p.code; };
  document.getElementById('watch').onclick = () => {
    const c = document.getElementById('tvcode').value.trim().toUpperCase();
    if (c.length === 5) location.hash = '#/tv/' + c; else toast('Party codes have 5 letters and numbers.', true);
  };
}

window.addEventListener('hashchange', route);
route();
