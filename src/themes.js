// Themes drive both the app UI (CSS variables) and the key palette on the hardware.
// Tally colors (red PGM / green PVW) stay unambiguous in every theme.

const THEMES = {
  'broadcast-dark': {
    name: 'Broadcast Dark',
    ui: { bg: '#0a0c10', panel: '#12151b', card: '#171b22', line: '#232833', text: '#e7ebf2', muted: '#8a94a6', primary: '#2563eb', primaryText: '#ffffff' },
    key: { base: '#05070a', idle: '#1b1f27', text: '#d5dbe5', red: '#e5202a', green: '#16a34a', amber: '#f2b01e', orange: '#ff7a00', blue: '#2563eb' },
  },
  'ba-light': {
    name: 'BA Light',
    ui: { bg: '#f3f5fd', panel: '#ffffff', card: '#ffffff', line: '#e3e7f2', text: '#0f172a', muted: '#64748b', primary: '#2563eb', primaryText: '#ffffff' },
    key: { base: '#eef1fa', idle: '#ffffff', text: '#0f172a', red: '#dc2626', green: '#16a34a', amber: '#f59e0b', orange: '#f97316', blue: '#2563eb', light: true },
  },
  'studio-graphite': {
    name: 'Studio Graphite',
    ui: { bg: '#161616', panel: '#1f1f1f', card: '#262626', line: '#333333', text: '#ededed', muted: '#9a9a9a', primary: '#f2b01e', primaryText: '#151005' },
    key: { base: '#0d0d0d', idle: '#2a2a2a', text: '#e5e5e5', red: '#ff2b2b', green: '#1fd15a', amber: '#ffc21a', orange: '#ff8a00', blue: '#4c8dff' },
  },
  midnight: {
    name: 'Midnight',
    ui: { bg: '#070b1a', panel: '#0d1430', card: '#111a3b', line: '#1d2a5a', text: '#e2e8ff', muted: '#8391c2', primary: '#5b8cff', primaryText: '#ffffff' },
    key: { base: '#040714', idle: '#141d42', text: '#cfd8ff', red: '#ff3b5c', green: '#22c55e', amber: '#fbbf24', orange: '#fb923c', blue: '#5b8cff' },
  },
  'high-contrast': {
    name: 'High Contrast',
    ui: { bg: '#000000', panel: '#0a0a0a', card: '#111111', line: '#3a3a3a', text: '#ffffff', muted: '#bdbdbd', primary: '#ffd400', primaryText: '#000000' },
    key: { base: '#000000', idle: '#1a1a1a', text: '#ffffff', red: '#ff0000', green: '#00e040', amber: '#ffd400', orange: '#ff8000', blue: '#2f7bff' },
  },
};

export function listThemes() {
  return Object.entries(THEMES).map(([id, t]) => ({ id, name: t.name, ui: t.ui, key: t.key }));
}

export function getTheme(id) {
  return THEMES[id] ?? THEMES['broadcast-dark'];
}

const hex = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return toHex(...A.map((v, i) => v + (B[i] - v) * t)); };
const readable = (bg) => { const [r, g, b] = hex(bg); return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#111111' : '#ffffff'; };

/** Build the full key palette for a theme. */
export function makePalette(themeId) {
  const k = getTheme(themeId).key;
  const idleOf = (c) => k.light
    ? { bg: mix(c, '#ffffff', 0.88), fg: mix(c, '#000000', 0.25), edge: mix(c, '#ffffff', 0.6) }
    : { bg: mix(c, k.base, 0.82), fg: mix(c, '#ffffff', 0.62), edge: mix(c, k.base, 0.6) };
  const onOf = (c) => ({ bg: c, fg: readable(c), edge: mix(c, '#ffffff', 0.35) });
  const neutral = { bg: k.idle, fg: k.text, edge: mix(k.idle, k.light ? '#000000' : '#ffffff', 0.12) };
  return {
    blank:    { bg: k.base, fg: k.base, edge: k.base },
    pgmIdle:  idleOf(k.red),
    pgmOn:    onOf(k.red),
    pvwIdle:  idleOf(k.green),
    pvwOn:    onOf(k.green),
    trans:    idleOf(k.amber),
    transHot: onOf(k.amber),
    gfxIdle:  neutral,
    gfxOn:    onOf(k.orange),
    cgIdle:   idleOf(k.blue),
    cgOn:     onOf(k.blue),
    cgAir:    onOf(k.orange),
    nav:      { ...neutral, fg: mix(k.text, k.idle, 0.35) },
    recOn:    onOf(k.red),
    offline:  { bg: mix(k.idle, k.base, 0.5), fg: mix(k.text, k.base, 0.65), edge: mix(k.idle, k.base, 0.3) },
    base:     k.base,
  };
}
