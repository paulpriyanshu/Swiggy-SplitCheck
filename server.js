// Next.js serves the pages. This file adds the one thing Next doesn't do itself:
// a WebSocket for the live rooms, on the same port.
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import next from 'next';
import { Rooms } from './src/rooms.js';
import { makeSocket } from './src/socket.js';
import { Channels } from './src/channels.js';
import { Telegram } from './src/bridges/telegram.js';
import { makePreview } from './src/bridges/preview.js';
import { makeSampleProvider } from './src/providers/sample.js';
import { isProd, loadKeys, pickModel } from './src/agents/pick.js';
import { Agents } from './src/agents/index.js';
import { makeDb } from './src/db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dev = process.argv.includes('--dev');
const prod = isProd(); // read before Next.js sets NODE_ENV itself
loadKeys(here);
const port = Number(process.env.PORT) || 3000;
const lanIp = () => Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal)?.address;

const provider = makeSampleProvider({ demoRush: process.argv.includes('--rush') });
const llm = pickModel({ prod, dir: here });
const db = makeDb();
const shared = { agents: new Agents(llm), channels: null, db };
const rooms = new Rooms(provider, shared);
const channels = shared.channels = new Channels({ provider, rooms, file: path.join(here, 'data', 'channels.json'), db });
const telegram = new Telegram({ rooms, api: process.env.TELEGRAM_API });
globalThis.splitcheck = { provider, channels, telegram, lanUrl: () => (lanIp() ? `http://${lanIp()}:${port}` : null) }; // read by app/api/outlets
setInterval(() => rooms.sweep(), 600e3).unref();
setInterval(() => rooms.refreshLoads(), 30e3).unref();

let heard = null;
async function checkModel() {
  await llm.check();
  const now = llm.on ? `Agents are using ${llm.model}${llm.cloud ? ` (Gemini, up to ${llm.daily} requests a day)` : ' (Ollama, on this computer)'}` : `Agents are running without a model. ${llm.problem}`;
  if (now !== heard) { console.log('  ' + now); heard = now; rooms.map.forEach((r) => r.push()); }
}
setInterval(checkModel, 15e3).unref();

// Build the site when there's no build yet, or the code has changed since the last one.
function needsBuild() {
  let built; try { built = fs.statSync(path.join(here, '.next', 'BUILD_ID')).mtimeMs; } catch { return true; }
  const newer = (p) => {
    let s; try { s = fs.statSync(p); } catch { return false; }
    return s.isDirectory() ? fs.readdirSync(p).some((f) => newer(path.join(p, f))) : s.mtimeMs > built;
  };
  return ['app', 'components', 'lib', 'public', 'next.config.mjs', 'package-lock.json'].some((f) => newer(path.join(here, f)));
}
if (!dev && needsBuild()) {
  console.log('\n  Building the site. This takes a few seconds, and only happens after changes.\n');
  const r = spawnSync(process.execPath, [path.join(here, 'node_modules', 'next', 'dist', 'bin', 'next'), 'build'], { cwd: here, stdio: 'inherit' });
  if (r.status !== 0) { console.error('\n  The build failed, so the server did not start. The error is above.\n'); process.exit(1); }
}

const app = next({ dev, dir: here, port, hostname: 'localhost' });
await app.prepare();
const pages = app.getRequestHandler(), upgrade = app.getUpgradeHandler();
const wss = makeSocket({ rooms, lanIp, port, preview: makePreview(rooms), db });

http.createServer((req, res) => pages(req, res))
  .on('upgrade', (req, socket, head) => {
    if (req.url.split('?')[0] === '/ws') wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    else upgrade(req, socket, head); // Next's own hot reload
  })
  .on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `\n  Port ${port} is already in use. Stop the other server, or run: PORT=3001 npm start\n` : e); process.exit(1); })
  .listen(port, () => {
    const ip = lanIp();
    console.log(`\n  SplitCheck is running\n\n  This computer   http://localhost:${port}${ip ? `\n  Same Wi-Fi      http://${ip}:${port}` : ''}\n`);
    checkModel(); telegram.start();
    db?.ready.then(() => console.log('  Saving chats to the database')).catch(() => {});
  });
