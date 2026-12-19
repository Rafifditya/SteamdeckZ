// Key model: turns a key definition + live state into a view (what to draw),
// and executes a key press against the active backend.
//
// Key definitions (in config.pages):
//   {"pgm":"CAM1"}   program bus  – cut source straight to air      (red tally)
//   {"pvw":"CAM1"}   preview bus  – put source on preview           (green tally)
//   {"do":"cut"} {"do":"auto"} {"do":"ftb"} {"do":"take"} {"do":"rec"} {"do":"stream"}
//   {"gfx":"LT"}     toggle a downstream graphic / overlay channel
//   {"layer":"PIP"}  toggle a layer (vMix MultiView layer / OBS scene item)
//   {"cg":0}         load CG preset #0 into its graphic (arms it for TAKE)
//   {"page":"cg"}    switch this deck to another page
//   null             blank key


export function keyView(key, ctx) {
  return { ...viewOf(key, ctx), base: ctx.palette.base };
}

function viewOf(key, ctx) {
  const { config, snap, deckState, palette: PALETTE } = ctx;
  if (!key) return { kind: 'blank', label: '', sub: '', ...PALETTE.blank };
  const off = !snap.connected;
  const src = (id) => config.sources.find((s) => s.id === id);

  if (key.pgm) {
    const on = snap.pgm.has(key.pgm);
    return { kind: 'pgm', bus: 'PGM', label: src(key.pgm)?.label ?? key.pgm, sub: 'PGM', on,
      ...(off ? PALETTE.offline : on ? PALETTE.pgmOn : PALETTE.pgmIdle) };
  }
  if (key.pvw) {
    const on = snap.pvw.has(key.pvw);
    const air = snap.pgm.has(key.pvw);
    return { kind: 'pvw', bus: 'PVW', label: src(key.pvw)?.label ?? key.pvw, sub: air ? 'ON AIR' : 'PVW', on, air,
      ...(off ? PALETTE.offline : on ? PALETTE.pvwOn : PALETTE.pvwIdle) };
  }
  if (key.do) {
    const d = key.do;
    const labels = { cut: 'CUT', auto: 'AUTO', ftb: 'FTB', take: 'TAKE', rec: 'REC', stream: 'STREAM' };
    let on = false, pal = PALETTE.trans, sub = 'TRANS';
    if (d === 'ftb') { on = snap.ftb; pal = on ? PALETTE.pgmOn : PALETTE.trans; sub = on ? 'BLACK' : 'FADE'; }
    if (d === 'rec') { on = snap.rec; pal = on ? PALETTE.recOn : PALETTE.gfxIdle; sub = on ? '● REC' : 'OFF'; }
    if (d === 'stream') { on = snap.stream; pal = on ? PALETTE.recOn : PALETTE.gfxIdle; sub = on ? '● LIVE' : 'OFF'; }
    if (d === 'take') {
      const armed = deckState?.armed;
      const g = armed != null ? config.cg?.[armed]?.graphic : null;
      on = !!(g && snap.gfx[g]);
      pal = on ? PALETTE.gfxOn : armed != null ? PALETTE.transHot : PALETTE.trans;
      sub = armed != null ? (config.cg[armed].label) : 'NO CG';
    }
    if (d === 'auto' || d === 'cut') pal = PALETTE.transHot;
    return { kind: 'do', label: labels[d] ?? d.toUpperCase(), sub, on, ...(off ? PALETTE.offline : pal) };
  }
  if (key.gfx) {
    const g = config.graphics?.[key.gfx];
    const on = !!snap.gfx[key.gfx];
    return { kind: 'gfx', label: g?.label ?? key.gfx, sub: on ? 'ON AIR' : 'DSK', on,
      ...(off ? PALETTE.offline : on ? PALETTE.gfxOn : PALETTE.gfxIdle) };
  }
  if (key.layer) {
    const l = config.layers?.[key.layer];
    const on = !!snap.layer[key.layer];
    return { kind: 'layer', label: l?.label ?? key.layer, sub: on ? 'LAYER ON' : 'LAYER', on,
      ...(off ? PALETTE.offline : on ? PALETTE.gfxOn : PALETTE.gfxIdle) };
  }
  if (key.cg !== undefined) {
    const c = config.cg?.[key.cg];
    if (!c) return { kind: 'blank', label: '', sub: '', ...PALETTE.blank };
    const loaded = !!snap.cg[key.cg];
    const air = loaded && !!snap.gfx[c.graphic];
    const armed = deckState?.armed === key.cg;
    return { kind: 'cg', label: c.label, sub: air ? 'ON AIR' : c.sub ?? 'CG', on: loaded || armed, air,
      ...(off ? PALETTE.offline : air ? PALETTE.cgAir : (loaded || armed) ? PALETTE.cgOn : PALETTE.cgIdle) };
  }
  if (key.page) {
    return { kind: 'page', label: key.label ?? key.page.toUpperCase(), sub: 'PAGE ▸', on: false, ...PALETTE.nav };
  }
  return { kind: 'blank', label: '?', sub: '', ...PALETTE.blank };
}

/**
 * Execute a key press. `deckState` is per-surface state ({page, armed}).
 * Returns an optional surface action ({page}) for the caller to apply.
 */
export async function pressKey(key, { config, backend, deckState, log }) {
  if (!key) return;
  const src = (id) => {
    const s = config.sources.find((x) => x.id === id);
    if (!s) throw new Error(`Unknown source "${id}"`);
    return s;
  };
  if (key.page) return { page: key.page };
  if (key.pgm) return backend.program(src(key.pgm));
  if (key.pvw) return backend.preview(src(key.pvw));
  if (key.gfx) {
    const g = config.graphics?.[key.gfx];
    if (!g) throw new Error(`Unknown graphic "${key.gfx}"`);
    return backend.gfx(g);
  }
  if (key.layer) {
    const l = config.layers?.[key.layer];
    if (!l) throw new Error(`Unknown layer "${key.layer}"`);
    return backend.layer(l);
  }
  if (key.cg !== undefined) {
    const c = config.cg?.[key.cg];
    if (!c) return;
    const g = config.graphics?.[c.graphic];
    if (!g) throw new Error(`CG "${c.label}" points at unknown graphic "${c.graphic}"`);
    deckState.armed = key.cg;
    await backend.setText(g, c.fields ?? {});
    log?.(`CG loaded: ${c.label}`);
    return;
  }
  switch (key.do) {
    case 'cut': return backend.cut();
    case 'auto': return backend.auto();
    case 'ftb': return backend.ftb();
    case 'rec': return backend.rec();
    case 'stream': return backend.stream();
    case 'take': {
      const c = config.cg?.[deckState.armed];
      if (!c) return;
      return backend.gfx(config.graphics[c.graphic]);
    }
  }
}

/** Pick the best layout grid for a surface with `count` keys. */
export function pickGrid(page, count) {
  if (!page) return [];
  if (page[String(count)]) return page[String(count)];
  const sizes = Object.keys(page).map(Number).sort((a, b) => a - b);
  const fit = sizes.filter((n) => n <= count).pop() ?? sizes[0];
  return page[String(fit)] ?? [];
}
