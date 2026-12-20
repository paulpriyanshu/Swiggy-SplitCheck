// npm run check-gemini: one small request, to see whether the key and the model work.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Agents } from '../src/agents/index.js';
import { pickModel } from '../src/agents/pick.js';

const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
try { process.loadEnvFile(path.join(here, '.env.local')); } catch { /* no such file */ }
const llm = pickModel({ prod: true, dir: here });
await llm.check();
if (!llm.on) { console.log(`Not ready. ${llm.problem}`); process.exit(1); }
const model = llm.wanted;
try {
  const got = await new Agents(llm).listen('misal pav khane ka mann hai', { known: [], otherNames: [] });
  console.log(`${model} works. From "misal pav khane ka mann hai" it read: ${JSON.stringify(got)}`);
} catch (e) { await llm.check(); console.log(`That didn't work: ${e.message}. ${llm.problem ?? (llm.wanted !== model ? 'Run this again to try the backup model.' : '')}`); process.exitCode = 1; }
console.log(`Used ${llm.used.count} of ${llm.daily} requests today.`);
