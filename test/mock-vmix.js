// Minimal vMix API emulator for development & tests: `node test/mock-vmix.js [port]`
import http from 'node:http';

export function createMockVmix() {
  const st = {
    active: 1, preview: 2, ftb: false, rec: false, stream: false, fader: 0,
    overlays: { 1: null, 2: null, 3: null, 4: null },
    inputs: [
      ...['Camera 1', 'Camera 2', 'Camera 3', 'Camera 4', 'VT Opening', 'VT Package', 'Bars'].map((t, i) => ({ n: i + 1, title: t, layers: new Set(), texts: {} })),
      { n: 8, title: 'LowerThird', layers: new Set(), texts: { 'Name.Text': '', 'Title.Text': '' } },
      { n: 9, title: 'Bug', layers: new Set(), texts: {} },
      { n: 10, title: 'Ticker', layers: new Set(), texts: { 'Message.Text': '' } },
      { n: 11, title: 'FullScreen', layers: new Set(), texts: {} },
    ],
  };
  const calls = [];
  const find = (ref) => st.inputs.find((i) => String(i.n) === String(ref) || i.title.toLowerCase() === String(ref).toLowerCase());
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const xml = () => `<vmix><version>27.0.0.0</version><inputs>${st.inputs.map((i) =>
    `<input key="k${i.n}" number="${i.n}" type="Capture" title="${esc(i.title)}" shortTitle="${esc(i.title)}" state="Running">${[...i.layers].map((l) => `<overlay index="${l - 1}" key="k${l}"/>`).join('')}${Object.entries(i.texts).map(([k, v], idx) => `<text index="${idx}" name="${k}">${esc(v)}</text>`).join('')}${esc(i.title)}</input>`).join('')}</inputs>
<overlays>${[1, 2, 3, 4, 5, 6].map((n) => `<overlay number="${n}">${st.overlays[n] ?? ''}</overlay>`).join('')}</overlays>
<preview>${st.preview}</preview><active>${st.active}</active><fadeToBlack>${st.ftb ? 'True' : 'False'}</fadeToBlack>
<recording>${st.rec ? 'True' : 'False'}</recording><streaming>${st.stream ? 'True' : 'False'}</streaming></vmix>`;

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const f = u.searchParams.get('Function');
    if (f) {
      const inp = u.searchParams.get('Input');
      const val = u.searchParams.get('Value');
      calls.push({ f, inp, val, name: u.searchParams.get('SelectedName') });
      const i = inp ? find(inp) : null;
      let m;
      switch (true) {
        case f === 'PreviewInput': st.preview = i.n; break;
        case f === 'CutDirect': st.active = i.n; break;
        case f === 'Cut': case f === 'Transition1': case f === 'Fade': [st.active, st.preview] = [st.preview, st.active]; break;
        case f === 'FadeToBlack': st.ftb = !st.ftb; break;
        case f === 'StartStopRecording': st.rec = !st.rec; break;
        case f === 'StartStopStreaming': st.stream = !st.stream; break;
        case f === 'SetFader': {
          const v = Number(val);
          const end = st.faderTop ? 0 : 255;          // the end that completes the transition
          if (v === end) { [st.active, st.preview] = [st.preview, st.active]; st.faderTop = !st.faderTop; }
          st.fader = v; break;
        }
        case f === 'SetText': i.texts[u.searchParams.get('SelectedName')] = val; break;
        case f === 'MultiViewOverlay': { const l = Number(val); i.layers.has(l) ? i.layers.delete(l) : i.layers.add(l); break; }
        case !!(m = f.match(/^OverlayInput(\d)(In|Out)?$/)): {
          const ch = Number(m[1]);
          if (m[2] === 'In') st.overlays[ch] = i.n;
          else if (m[2] === 'Out') st.overlays[ch] = null;
          else st.overlays[ch] = st.overlays[ch] === i.n ? null : i.n;
          break;
        }
        default: res.writeHead(500); return res.end('Unknown function');
      }
      res.writeHead(200); return res.end('Function completed successfully.');
    }
    if (u.pathname.startsWith('/api')) { res.writeHead(200, { 'Content-Type': 'text/xml' }); return res.end(xml()); }
    res.writeHead(404); res.end();
  });
  return { server, st, calls };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] ?? 8088);
  createMockVmix().server.listen(port, () => console.log(`Mock vMix on :${port}`));
}
