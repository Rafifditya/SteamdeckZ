// Key images for the Elgato plugin: SVG in the same design as the app's renderer,
// rasterised with resvg (WebAssembly) using the bundled Outfit font, so keys look
// identical on Mac and Windows without native modules.
import fs from 'node:fs';
import path from 'node:path';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

let ready = null;
let fonts = [];

export function initRenderer(assetDir) {
  ready ??= (async () => {
    await initWasm(fs.readFileSync(path.join(assetDir, 'resvg.wasm')));
    fonts = ['Outfit-700.ttf', 'Outfit-600.ttf'].map((f) => new Uint8Array(fs.readFileSync(path.join(assetDir, f))));
  })();
  return ready;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Outfit Bold advance widths (em) — close enough to fit labels without a canvas.
const W = { ' ': 0.24, I: 0.27, J: 0.45, 1: 0.42, M: 0.86, W: 0.95, '.': 0.25, ',': 0.25, '-': 0.4, '/': 0.4, '●': 0.62, '▸': 0.5 };
const width = (t, size) => [...String(t)].reduce((a, ch) => a + (W[ch] ?? (/[a-z]/.test(ch) ? 0.53 : 0.63)), 0) * size;
const fit = (t, maxW, start, min) => { let s = start; while (s > min && width(t, s) > maxW) s -= 1; return s; };

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + (amt > 0 ? (255 - v) * amt : v * amt))));
  return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** Build the key SVG for a view (same view model as the desktop app). */
export function keySvg(v, S = 144) {
  const u = S / 96;
  const base = v.base ?? '#000';
  if (v.kind === 'blank') return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><rect width="${S}" height="${S}" fill="${base}"/></svg>`;
  const parts = [];
  parts.push(`<rect width="${S}" height="${S}" fill="${base}"/>`);
  parts.push(`<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(v.bg, 0.12)}"/><stop offset="1" stop-color="${shade(v.bg, -0.18)}"/></linearGradient></defs>`);
  parts.push(`<rect x="${3 * u}" y="${3 * u}" width="${S - 6 * u}" height="${S - 6 * u}" rx="${10 * u}" fill="url(#g)" stroke="${v.edge}" stroke-width="${2 * u}"/>`);
  if (v.kind === 'pgm' || v.kind === 'pvw') parts.push(`<rect x="${3 * u}" y="${18 * u}" width="${4 * u}" height="${S - 36 * u}" fill="${v.on ? 'rgba(255,255,255,0.85)' : v.edge}"/>`);
  if (v.kind === 'pvw' && v.air) parts.push(`<circle cx="${S - 16 * u}" cy="${16 * u}" r="${6 * u}" fill="#ff2a33"/>`);

  const maxW = S - 16 * u;
  const label = String(v.label ?? '');
  const words = label.split(' ');
  const text = (t, y, size, weight, opacity = 1) =>
    `<text x="${S / 2}" y="${y}" font-family="Outfit" font-weight="${weight}" font-size="${size}" fill="${v.fg}" fill-opacity="${opacity}" text-anchor="middle" dominant-baseline="central">${esc(t)}</text>`;
  if (words.length > 1 && label.length > 7) {
    const mid = Math.ceil(words.length / 2);
    const l1 = words.slice(0, mid).join(' '), l2 = words.slice(mid).join(' ');
    const size = Math.min(fit(l1, maxW, 20 * u, 10 * u), fit(l2, maxW, 20 * u, 10 * u));
    parts.push(text(l1, S * 0.31, size, 700), text(l2, S * 0.31 + size, size, 700));
  } else {
    parts.push(text(label, S * 0.44, fit(label, maxW, 26 * u, 10 * u), 700));
  }
  if (v.sub) {
    const sub = String(v.sub).toUpperCase();
    parts.push(text(sub, S - 16 * u, fit(sub, maxW, 12 * u, 8 * u), 600, 0.75));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${parts.join('')}</svg>`;
}

const cache = new Map();
/** View → PNG data URL ready for action.setImage(). */
export function keyImage(view, size = 144) {
  const svg = keySvg(view, size);
  const hit = cache.get(svg);
  if (hit) return hit;
  const png = new Resvg(svg, { font: { fontBuffers: fonts, defaultFontFamily: 'Outfit', loadSystemFonts: false } }).render().asPng();
  const url = `data:image/png;base64,${Buffer.from(png).toString('base64')}`;
  if (cache.size > 500) cache.clear();
  cache.set(svg, url);
  return url;
}
