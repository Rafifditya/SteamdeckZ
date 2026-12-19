// Builds the Elgato plugin folder (id.co.scm.steamdeckz.sdPlugin): bundle, manifest, PI, assets.
// `node build.mjs` → then `npx streamdeck pack id.co.scm.steamdeckz.sdPlugin` for the installer file.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const here = path.dirname(new URL(import.meta.url).pathname);
const require = createRequire(import.meta.url);
const root = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8'));
const SD = path.join(here, 'id.co.scm.steamdeckz.sdPlugin');
const ID = 'id.co.scm.steamdeckz';

await build({
  entryPoints: [path.join(here, 'src', 'plugin.js')],
  outfile: path.join(SD, 'bin', 'plugin.js'),
  bundle: true, platform: 'node', target: 'node20', format: 'esm',
  nodePaths: [path.join(here, 'node_modules'), path.join(here, '..', 'node_modules')],
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  legalComments: 'external', logLevel: 'warning',
});

fs.mkdirSync(path.join(SD, 'assets'), { recursive: true });
fs.copyFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm'), path.join(SD, 'assets', 'resvg.wasm'));
for (const f of ['Outfit-600.ttf', 'Outfit-700.ttf', 'OFL-Outfit.txt']) fs.copyFileSync(path.join(here, '..', 'assets', 'fonts', f), path.join(SD, 'assets', f));
fs.rmSync(path.join(SD, 'pi'), { recursive: true, force: true });
fs.cpSync(path.join(here, 'pi'), path.join(SD, 'pi'), { recursive: true });

const key = (uuid, name, tooltip) => ({
  UUID: `${ID}.${uuid}`, Name: name, Tooltip: tooltip,
  Icon: `imgs/actions/${uuid}`, PropertyInspectorPath: 'pi/index.html',
  States: [{ Image: `imgs/actions/${uuid}-key`, ShowTitle: false }],
  Controllers: ['Keypad'], SupportedInMultiActions: true, UserTitleEnabled: false,
});
const manifest = {
  $schema: 'https://schemas.elgato.com/streamdeck/plugins/manifest.json',
  UUID: ID,
  Name: 'SteamdeckZ',
  Version: `${root.version}.0`,
  Author: 'SCM Broadcast Support',
  Description: 'Video switcher for vMix and OBS: Program/Preview tally, CUT/AUTO/T-bar, lower thirds, CG and layers.',
  URL: 'https://github.com/Rafifditya/SteamdeckZ',
  Category: 'SteamdeckZ',
  CategoryIcon: 'imgs/category',
  Icon: 'imgs/plugin',
  CodePath: 'bin/plugin.js',
  SDKVersion: 2,
  Software: { MinimumVersion: '6.5' },
  OS: [{ Platform: 'mac', MinimumVersion: '12' }, { Platform: 'windows', MinimumVersion: '10' }],
  Nodejs: { Version: '20', Debug: 'enabled' },
  Actions: [
    key('program', 'Program', 'Cut a source straight to air (red tally)'),
    key('preview', 'Preview', 'Put a source on preview (green tally)'),
    key('cut', 'CUT', 'Cut preview to program'),
    key('auto', 'AUTO', 'Auto transition'),
    key('ftb', 'Fade to Black', 'Fade to black'),
    key('dsk', 'Graphic / DSK', 'Lower third, bug, ticker on/off air'),
    key('layer', 'Layer', 'Toggle a PIP / split layer'),
    key('cg', 'CG Preset', 'Load text into a lower third and arm it'),
    key('take', 'TAKE', 'Put the armed CG on/off air'),
    key('rec', 'Record', 'Start / stop recording'),
    key('stream', 'Stream', 'Start / stop streaming'),
    {
      UUID: `${ID}.tbar`, Name: 'T-Bar (dial)', Tooltip: 'Stream Deck + dial: turn = T-bar, push = AUTO, tap = CUT',
      Icon: 'imgs/actions/tbar', PropertyInspectorPath: 'pi/index.html',
      States: [{ Image: 'imgs/actions/tbar-key' }],
      Controllers: ['Encoder'],
      Encoder: { layout: '$B1', TriggerDescription: { Rotate: 'T-bar', Push: 'AUTO', Touch: 'CUT' } },
    },
  ],
};
fs.writeFileSync(path.join(SD, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`built ${ID}.sdPlugin v${manifest.Version}`);
