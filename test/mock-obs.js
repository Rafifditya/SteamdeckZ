// Minimal obs-websocket v5 emulator (no auth) for tests.
import { WebSocketServer } from 'ws';

export function createMockObs() {
  const st = {
    studio: false, program: 'CAM 1', preview: 'CAM 2', transition: 'Fade', rec: false, stream: false,
    scenes: ['CAM 1', 'CAM 2', 'CAM 3', 'CAM 4', 'VT 1', 'VT 2', 'BARS', 'BLACK', 'GFX'],
    items: { GFX: { LowerThird: [1, false], Bug: [2, false], Ticker: [3, false], FullScreen: [4, false] }, 'CAM 1': { 'PIP CAM 2': [10, false], 'Split Frame': [11, false] } },
    texts: { 'LT Name': '', 'LT Title': '', 'Ticker Text': '' },
  };
  const calls = [];
  const wss = new WebSocketServer({ port: 0, handleProtocols: (p) => [...p][0] });
  const clients = new Set();
  const emit = (eventType, eventData) => clients.forEach((c) => c.send(JSON.stringify({ op: 5, d: { eventType, eventIntent: 1, eventData } })));
  const swap = () => { const p = st.program; st.program = st.preview; st.preview = p; emit('CurrentProgramSceneChanged', { sceneName: st.program }); emit('CurrentPreviewSceneChanged', { sceneName: st.preview }); };

  const handle = (type, d = {}) => {
    calls.push({ type, d, transition: st.transition });
    switch (type) {
      case 'GetStudioModeEnabled': return { studioModeEnabled: st.studio };
      case 'SetStudioModeEnabled': st.studio = d.studioModeEnabled; return {};
      case 'GetCurrentProgramScene': return { currentProgramSceneName: st.program };
      case 'GetCurrentPreviewScene': return { currentPreviewSceneName: st.preview };
      case 'SetCurrentProgramScene': st.program = d.sceneName; emit('CurrentProgramSceneChanged', { sceneName: st.program }); return {};
      case 'SetCurrentPreviewScene': st.preview = d.sceneName; emit('CurrentPreviewSceneChanged', { sceneName: st.preview }); return {};
      case 'TriggerStudioModeTransition': swap(); return {};
      case 'GetCurrentSceneTransition': return { currentSceneTransitionName: st.transition };
      case 'SetCurrentSceneTransition': st.transition = d.transitionName; return {};
      case 'GetRecordStatus': return { outputActive: st.rec };
      case 'GetStreamStatus': return { outputActive: st.stream };
      case 'ToggleRecord': st.rec = !st.rec; emit('RecordStateChanged', { outputActive: st.rec }); return {};
      case 'ToggleStream': st.stream = !st.stream; emit('StreamStateChanged', { outputActive: st.stream }); return {};
      case 'GetSceneItemId': { const it = st.items[d.sceneName]?.[d.sourceName]; if (!it) throw new Error('No item'); return { sceneItemId: it[0] }; }
      case 'GetSceneItemEnabled': { const it = Object.values(st.items[d.sceneName] ?? {}).find((x) => x[0] === d.sceneItemId); return { sceneItemEnabled: it[1] }; }
      case 'SetSceneItemEnabled': { const it = Object.values(st.items[d.sceneName]).find((x) => x[0] === d.sceneItemId); it[1] = d.sceneItemEnabled; emit('SceneItemEnableStateChanged', d); return {}; }
      case 'GetInputSettings': if (!(d.inputName in st.texts)) throw new Error('No input'); return { inputSettings: { text: st.texts[d.inputName] } };
      case 'SetInputSettings': st.texts[d.inputName] = d.inputSettings.text; return {};
      case 'SetTBarPosition': if (d.release && d.position >= 1) swap(); return {};
      case 'GetSceneList': return { scenes: st.scenes.map((s, i) => ({ sceneName: s, sceneIndex: i })) };
      case 'GetSceneItemList': return { sceneItems: Object.keys(st.items[d.sceneName] ?? {}).map((n) => ({ sourceName: n })) };
      case 'GetInputList': return { inputs: Object.keys(st.texts).map((n) => ({ inputName: n, inputKind: 'text_gdiplus_v3' })) };
      case 'GetSceneTransitionList': return { transitions: [{ transitionName: 'Cut' }, { transitionName: 'Fade' }] };
      default: throw new Error(`unsupported ${type}`);
    }
  };

  wss.on('connection', (ws) => {
    clients.add(ws);
    ws.on('close', () => clients.delete(ws));
    ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.5.0', rpcVersion: 1 } }));
    ws.on('message', (buf) => {
      const m = JSON.parse(buf);
      if (m.op === 1) return ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
      if (m.op === 6) {
        const { requestType, requestId, requestData } = m.d;
        let out;
        try { out = { requestType, requestId, requestStatus: { result: true, code: 100 }, responseData: handle(requestType, requestData) }; }
        catch (e) { out = { requestType, requestId, requestStatus: { result: false, code: 600, comment: e.message } }; }
        ws.send(JSON.stringify({ op: 7, d: out }));
      }
    });
  });
  return { wss, st, calls, port: () => wss.address().port };
}
