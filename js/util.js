// Small helpers shared by the scorekeeper screens and the TV.
import qrcode from './qrcode.js';

export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root) => (root || document).querySelector(sel);

/** The app's address without the #... part, for links and QR codes. */
export const BASE = location.origin + location.pathname.replace(/index\.html$/, '');
export const tvLink = code => BASE + '#/tv/' + code;
export const keeperLink = (code, key) => BASE + '#/join/' + code + '/' + key;

let toastTimer;
export function toast(msg, bad) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg; el.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.className = ''; }, bad ? 4500 : 2600);
}

/** A QR code as an SVG, black on white with a quiet border so phone cameras read it. */
export function qrSvg(text, label) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), pad = 3, size = n + pad * 2;
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) path += 'M' + (c + pad) + ' ' + (r + pad) + 'h1v1h-1z';
  return '<svg viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="' + esc(label || 'QR code') + '" shape-rendering="crispEdges">' +
    '<rect width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + path + '" fill="#000"/></svg>';
}

export async function copyText(text, what) {
  try { await navigator.clipboard.writeText(text); toast((what || 'Link') + ' copied'); } catch (e) { window.prompt('Copy this:', text); }
}
export function shareLink(title, text, url) {
  if (navigator.share) return navigator.share({ title: title, text: text, url: url }).catch(() => {});
  return copyText(url);
}

/** Keeps the screen on (for the TV, and for a phone being mirrored). Asks again whenever the page comes back. */
let lock = null;
export function keepAwake() {
  if (!('wakeLock' in navigator)) return;
  const ask = () => { if (document.visibilityState === 'visible' && !lock) navigator.wakeLock.request('screen').then(l => { lock = l; l.addEventListener('release', () => { lock = null; }); }).catch(() => {}); };
  ask();
  document.addEventListener('visibilitychange', ask);
}

/** Recent parties on this device, newest first: [{ code, title, t }] */
export function recentParties() { try { return JSON.parse(localStorage.getItem('xg_recent') || '[]'); } catch (e) { return []; } }
export function rememberParty(code, title) {
  const list = recentParties().filter(p => p.code !== code);
  list.unshift({ code: code, title: title, t: Date.now() });
  localStorage.setItem('xg_recent', JSON.stringify(list.slice(0, 8)));
}
