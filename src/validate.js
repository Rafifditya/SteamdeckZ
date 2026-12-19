// Config validation — returns human-readable problems; empty array means valid.
export function validateConfig(c) {
  const p = [];
  if (!c || typeof c !== 'object') return ['Config must be an object'];
  if (!['vmix', 'obs'].includes(c.backend)) p.push('backend must be "vmix" or "obs"');
  for (const k of ['vmix', 'obs']) {
    const b = c[k];
    if (!b?.host) p.push(`${k}.host is required`);
    const port = Number(b?.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) p.push(`${k}.port must be 1–65535`);
  }
  if (c.obs) delete c.obs.hasPassword;

  if (!Array.isArray(c.sources)) p.push('sources must be a list');
  const ids = new Set();
  for (const s of c.sources ?? []) {
    if (!s.id) p.push('every source needs an id');
    else if (ids.has(s.id)) p.push(`duplicate source id "${s.id}"`);
    ids.add(s.id);
  }
  const gfx = c.graphics ?? {};
  const layers = c.layers ?? {};
  (c.cg ?? []).forEach((x, i) => {
    if (!gfx[x.graphic]) p.push(`CG #${i + 1} "${x.label}" uses unknown graphic "${x.graphic}"`);
  });

  if (!c.pages || !Object.keys(c.pages).length) p.push('at least one page is required');
  for (const [pid, page] of Object.entries(c.pages ?? {})) {
    for (const [size, rows] of Object.entries(page)) {
      if (!Array.isArray(rows)) { p.push(`page ${pid}/${size} must be a grid`); continue; }
      rows.forEach((row, r) => (row ?? []).forEach((k, col) => {
        if (!k) return;
        const at = `page "${pid}" (${size} keys) row ${r + 1} col ${col + 1}`;
        if (k.pgm && !ids.has(k.pgm)) p.push(`${at}: unknown source "${k.pgm}"`);
        if (k.pvw && !ids.has(k.pvw)) p.push(`${at}: unknown source "${k.pvw}"`);
        if (k.gfx && !gfx[k.gfx]) p.push(`${at}: unknown graphic "${k.gfx}"`);
        if (k.layer && !layers[k.layer]) p.push(`${at}: unknown layer "${k.layer}"`);
        if (k.page && !c.pages[k.page]) p.push(`${at}: unknown page "${k.page}"`);
        if (k.do && !['cut', 'auto', 'ftb', 'take', 'rec', 'stream'].includes(k.do)) p.push(`${at}: unknown action "${k.do}"`);
      }));
    }
  }
  const port = Number(c.panel?.port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) p.push('panel.port must be 1024–65535');
  return p;
}
