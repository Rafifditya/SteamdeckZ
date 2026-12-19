// Generates plugin icons (plugin, category, action list, default key states).
import { createCanvas } from '@napi-rs/canvas';
import fs from 'node:fs';
const out = new URL('../plugin/id.co.scm.steamdeckz.sdPlugin/imgs', import.meta.url).pathname;
fs.mkdirSync(`${out}/actions`, { recursive: true });

function tile(size, colors, bg = '#0f131a') {
  const c = createCanvas(size, size), x = c.getContext('2d');
  const m = size * 0.06;
  x.fillStyle = bg; x.beginPath(); x.roundRect(m, m, size - 2 * m, size - 2 * m, size * 0.2); x.fill();
  const g = 3, pad = size * 0.2, gap = size * 0.05, k = (size - 2 * pad - (g - 1) * gap) / g;
  colors.forEach((col, i) => { x.fillStyle = col; x.beginPath(); x.roundRect(pad + (i % g) * (k + gap), pad + Math.floor(i / g) * (k + gap), k, k, k * 0.22); x.fill(); });
  return c;
}
const grey = '#2a303c';
const logo = ['#ef2f38', grey, grey, grey, '#22c55e', grey, '#f2b01e', grey, '#2563eb'];
const save = (c, f) => fs.writeFileSync(`${out}/${f}`, c.toBuffer('image/png'));
save(tile(256, logo), 'plugin.png'); save(tile(512, logo), 'plugin@2x.png');
// category icon must be monochrome white on transparent
function mono(size) {
  const c = createCanvas(size, size), x = c.getContext('2d');
  const g = 3, pad = size * 0.1, gap = size * 0.08, k = (size - 2 * pad - (g - 1) * gap) / g;
  for (let i = 0; i < 9; i++) { x.fillStyle = [0, 4, 8].includes(i) ? '#ffffff' : 'rgba(255,255,255,0.45)'; x.beginPath(); x.roundRect(pad + (i % g) * (k + gap), pad + Math.floor(i / g) * (k + gap), k, k, k * 0.25); x.fill(); }
  return c;
}
save(mono(28), 'category.png'); save(mono(56), 'category@2x.png');

// action list icons: monochrome glyph-ish tiles (white on transparent)
function actionIcon(size, text, color) {
  const c = createCanvas(size, size), x = c.getContext('2d');
  x.strokeStyle = '#ffffff'; x.lineWidth = size * 0.07;
  x.beginPath(); x.roundRect(size * 0.1, size * 0.1, size * 0.8, size * 0.8, size * 0.18); x.stroke();
  x.fillStyle = color ?? '#ffffff'; x.beginPath(); x.roundRect(size * 0.1, size * 0.62, size * 0.8, size * 0.28, [0, 0, size * 0.18, size * 0.18]); x.fill();
  x.fillStyle = '#ffffff'; x.font = `bold ${size * 0.3}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, size / 2, size * 0.38);
  return c;
}
const acts = { program: ['PGM', '#ef2f38'], preview: ['PVW', '#22c55e'], cut: ['CUT', '#f2b01e'], auto: ['AUT', '#f2b01e'], ftb: ['FTB', '#f2b01e'],
  dsk: ['DSK', '#ff7a00'], layer: ['LYR', '#ff7a00'], cg: ['CG', '#2563eb'], take: ['TKE', '#ff7a00'], rec: ['REC', '#ef2f38'], stream: ['LIV', '#ef2f38'], tbar: ['T', '#f2b01e'] };
for (const [k, [t, col]] of Object.entries(acts)) {
  save(actionIcon(20, t, col), `actions/${k}.png`); save(actionIcon(40, t, col), `actions/${k}@2x.png`);
  // default key image (shown before the plugin draws tally)
  const key = createCanvas(144, 144), x = key.getContext('2d');
  x.fillStyle = '#05070a'; x.fillRect(0, 0, 144, 144);
  x.fillStyle = '#1b1f27'; x.beginPath(); x.roundRect(4, 4, 136, 136, 15); x.fill();
  x.strokeStyle = col; x.lineWidth = 3; x.stroke();
  x.fillStyle = col; x.font = 'bold 34px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 72, 66);
  fs.writeFileSync(`${out}/actions/${k}-key.png`, createCanvas(72, 72).toBuffer('image/png'));
  const small = createCanvas(72, 72); small.getContext('2d').drawImage(key, 0, 0, 72, 72);
  fs.writeFileSync(`${out}/actions/${k}-key.png`, small.toBuffer('image/png'));
  fs.writeFileSync(`${out}/actions/${k}-key@2x.png`, key.toBuffer('image/png'));
}
console.log('plugin icons written');
