// Generates build/icon.png (1024px, used by electron-builder for .icns/.ico) and panel/icon.png.
import { createCanvas } from '@napi-rs/canvas';
import fs from 'node:fs';

const S = 1024;
const c = createCanvas(S, S);
const x = c.getContext('2d');
// macOS-style squircle-ish tile with safe margin
const m = 100, r = 190;
x.beginPath(); x.roundRect(m, m, S - 2 * m, S - 2 * m, r);
const bg = x.createLinearGradient(0, m, 0, S - m);
bg.addColorStop(0, '#1d2330'); bg.addColorStop(1, '#0a0d13');
x.fillStyle = bg; x.fill();
x.lineWidth = 6; x.strokeStyle = '#2b3342'; x.stroke();

const keys = [['#ef2f38', 1], ['#2a303c', 0], ['#2a303c', 0], ['#2a303c', 0], ['#22c55e', 1], ['#2a303c', 0], ['#f2b01e', 1], ['#2a303c', 0], ['#2563eb', 1]];
const g = 3, pad = 210, gap = 34, k = (S - 2 * pad - (g - 1) * gap) / g;
keys.forEach(([col, lit], i) => {
  const kx = pad + (i % g) * (k + gap), ky = pad + Math.floor(i / g) * (k + gap);
  if (lit) { x.shadowColor = col; x.shadowBlur = 60; }
  x.beginPath(); x.roundRect(kx, ky, k, k, 34);
  const kg = x.createLinearGradient(0, ky, 0, ky + k);
  kg.addColorStop(0, col); kg.addColorStop(1, lit ? col + 'cc' : '#1c212b');
  x.fillStyle = kg; x.fill();
  x.shadowBlur = 0;
});
fs.mkdirSync('build', { recursive: true });
fs.writeFileSync('build/icon.png', c.toBuffer('image/png'));
const small = createCanvas(256, 256); small.getContext('2d').drawImage(c, 0, 0, 256, 256);
fs.writeFileSync('panel/icon.png', small.toBuffer('image/png'));
console.log('icons written');
