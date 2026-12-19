// Draws key images for Stream Deck LCD keys (RGBA buffers).
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// Fonts are unpacked from app.asar in packaged builds (native code can't read inside asar).
const fontDir = path.join(here, '..', 'assets', 'fonts').replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
GlobalFonts.registerFromPath(path.join(fontDir, 'Outfit-700.ttf'), 'SDInter');
GlobalFonts.registerFromPath(path.join(fontDir, 'Outfit-600.ttf'), 'SDInterSemi');

const cache = new Map();

function fitText(ctx, text, maxW, start, min, family) {
  let size = start;
  do {
    ctx.font = `${size}px ${family}`;
    if (ctx.measureText(text).width <= maxW) break;
    size -= 1;
  } while (size > min);
  return size;
}

/** Render a key view to RGBA. Cached by content so redraws are cheap. */
export function renderKey(view, w, h) {
  const id = `${w}x${h}|${view.base}|${view.kind}|${view.label}|${view.sub}|${view.bg}|${view.fg}|${view.edge}|${view.air ? 1 : 0}`;
  const hit = cache.get(id);
  if (hit) return hit;

  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  const u = w / 96; // design unit: drawn on a 96px grid, scaled to the device

  ctx.fillStyle = view.base ?? '#000';
  ctx.fillRect(0, 0, w, h);
  if (view.kind === 'blank') return store(id, ctx, w, h);

  // body
  const r = 10 * u;
  ctx.beginPath();
  ctx.roundRect(3 * u, 3 * u, w - 6 * u, h - 6 * u, r);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, shade(view.bg, 0.12));
  grad.addColorStop(1, shade(view.bg, -0.18));
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 2 * u;
  ctx.strokeStyle = view.edge;
  ctx.stroke();

  // bus strip on the left for PGM/PVW
  if (view.kind === 'pgm' || view.kind === 'pvw') {
    ctx.fillStyle = view.on ? 'rgba(255,255,255,0.85)' : view.edge;
    ctx.fillRect(3 * u, 18 * u, 4 * u, h - 36 * u);
  }
  // "on air" corner dot on preview keys whose source is live
  if (view.kind === 'pvw' && view.air) {
    ctx.fillStyle = '#ff2a33';
    ctx.beginPath();
    ctx.arc(w - 16 * u, 16 * u, 6 * u, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = view.fg;
  const label = String(view.label ?? '');
  const words = label.split(' ');
  const maxW = w - 16 * u;
  if (words.length > 1 && label.length > 7) {
    const mid = Math.ceil(words.length / 2);
    const l1 = words.slice(0, mid).join(' ');
    const l2 = words.slice(mid).join(' ');
    const size = Math.min(fitText(ctx, l1, maxW, 20 * u, 10 * u, 'SDInter'), fitText(ctx, l2, maxW, 20 * u, 10 * u, 'SDInter'));
    ctx.font = `${size}px SDInter`;
    ctx.fillText(l1, w / 2, h * 0.31);
    ctx.fillText(l2, w / 2, h * 0.31 + size);
  } else {
    const size = fitText(ctx, label, maxW, 26 * u, 10 * u, 'SDInter');
    ctx.font = `${size}px SDInter`;
    ctx.fillText(label, w / 2, h * 0.44);
  }

  if (view.sub) {
    ctx.globalAlpha = 0.75;
    const sub = String(view.sub).toUpperCase();
    const size = fitText(ctx, sub, maxW, 12 * u, 8 * u, 'SDInterSemi');
    ctx.font = `${size}px SDInterSemi`;
    ctx.fillText(sub, w / 2, h - 16 * u);
    ctx.globalAlpha = 1;
  }
  return store(id, ctx, w, h);
}

/** Status strip for Stream Deck + LCD. */
export function renderStrip(snap, backendName, w, h, pal = {}) {
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = pal.base ?? '#07080a';
  ctx.fillRect(0, 0, w, h);
  const seg = w / 4;
  const cell = (i, title, value, color) => {
    const x = i * seg;
    ctx.fillStyle = '#1a1d22';
    ctx.fillRect(x + seg - 1, 10, 1, h - 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7b8494';
    ctx.font = '13px SDInterSemi';
    ctx.fillText(title, x + seg / 2, 26);
    ctx.fillStyle = color;
    const size = fitText(ctx, value || '—', seg - 16, 22, 11, 'SDInter');
    ctx.font = `${size}px SDInter`;
    ctx.fillText(value || '—', x + seg / 2, 62);
  };
  cell(0, 'PROGRAM', snap.pgmName, '#ff4d55');
  cell(1, 'PREVIEW', snap.pvwName, '#3ddc74');
  cell(2, 'T-BAR / AUTO', 'turn · press', '#f3d48a');
  cell(3, backendName.toUpperCase(), snap.connected ? (snap.stream ? '● LIVE' : snap.rec ? '● REC' : 'ONLINE') : 'OFFLINE',
    snap.connected ? (snap.stream || snap.rec ? '#ff4d55' : '#9fbfff') : '#6b7280');
  return ctx.getImageData(0, 0, w, h).data;
}

function store(id, ctx, w, h) {
  const data = ctx.getImageData(0, 0, w, h).data;
  if (cache.size > 600) cache.clear();
  cache.set(id, data);
  return data;
}

export function renderPng(view, size = 144) {
  // for previews/tests
  const data = renderKey(view, size, size);
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  img.data.set(data);
  ctx.putImageData(img, 0, 0);
  return c.toBuffer('image/png');
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + (amt > 0 ? (255 - v) * amt : v * amt))));
  const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
