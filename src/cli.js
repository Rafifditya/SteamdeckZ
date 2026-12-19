#!/usr/bin/env node
// Headless mode: `node src/cli.js [--config path] [--no-hardware]`
// Same engine as the desktop app, without a window. Useful on a rack PC or for testing.
import path from 'node:path';
import { Core } from './core.js';
import { startServer } from './server.js';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const configPath = path.resolve(opt('--config') ?? 'config.json');

const core = new Core({ configPath, hardware: !args.includes('--no-hardware') });
core.version = process.env.npm_package_version ?? 'dev';
core.start();
const srv = await startServer(core);

const shutdown = async () => { await core.stop(); await srv.close(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
