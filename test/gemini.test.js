import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Agents } from '../src/agents/index.js';
import { Gemini } from '../src/agents/gemini.js';
import { Ollama } from '../src/agents/ollama.js';
import { isProd, pickModel } from '../src/agents/pick.js';

// No test here reaches Google. fetchFn is always a stand-in.
const part = (text, o = {}) => ({ candidates: [{ content: { parts: [{ text, ...o }] } }] });
const answer = (text) => ({ ok: true, json: async () => part(text) });
const refuse = (status, error = {}) => ({ ok: false, status, json: async () => ({ error }) });
async function gemini(reply, o = {}) {
  const calls = [], g = new Gemini({ key: 'test', fetchFn: async (url, q) => { calls.push({ url, ...q, body: JSON.parse(q.body) }); return reply(calls.length); }, ...o });
  await g.check(); return { g, calls };
}
const hi = [{ role: 'system', content: 'Be brief' }, { role: 'user', content: 'hi' }];

test('Gemini is only for production, even when a key is set', () => {
  assert.equal(isProd(['node', 'server.js'], {}), false); assert.equal(isProd(['node', 'server.js', '--rush'], { GEMINI_API_KEY: 'x' }), false);
  assert.equal(isProd(['--prod'], {}), true); assert.equal(isProd([], { NODE_ENV: 'production' }), true); assert.equal(isProd(['--dev'], { NODE_ENV: 'production' }), false);
  const local = pickModel({ prod: false }); assert.ok(local instanceof Ollama && !local.cloud); assert.ok(pickModel({ prod: true }).cloud);
});

test('checking costs nothing, and requests are small', async () => {
  const { g, calls } = await gemini(() => answer('Namaste'));
  for (let i = 0; i < 5; i++) await g.check(); assert.equal(calls.length, 0); assert.equal(g.on, true);
  assert.equal(await g.ask([...hi, { role: 'assistant', content: 'ok' }, { role: 'user', content: 'pay asha.k@okhdfc, ask @split' }], { max: 60, stop: ['\n'] }), 'Namaste');
  const [c] = calls; assert.match(c.url, /gemini-3\.1-flash-lite:generateContent$/); assert.ok(!c.url.includes('test')); assert.equal(c.headers['x-goog-api-key'], 'test');
  assert.deepEqual(c.body.contents.map((x) => x.role), ['user', 'model', 'user']); assert.equal(c.body.contents[2].parts[0].text, 'pay [UPI ID], ask @split');
  assert.equal(c.body.generationConfig.thinkingConfig.thinkingLevel, 'minimal'); assert.ok(c.body.generationConfig.maxOutputTokens < 200);
});

test('Gemini answers stream, without its thoughts', async () => {
  const bytes = Buffer.from([part('hmm', { thought: true }), part('Paneer '), part('sahi ₹ hai')].map((d) => `data: ${JSON.stringify(d)}\r\n\r\n`).join(''));
  const { g } = await gemini(() => ({ ok: true, body: (async function* () { for (let i = 0; i < bytes.length; i += 5) yield bytes.subarray(i, i + 5); })() }));
  const got = []; assert.equal(await g.ask(hi, { onText: (t) => got.push(t) }), 'Paneer sahi ₹ hai'); assert.deepEqual(got, ['Paneer ', 'Paneer sahi ₹ hai']);
});

test('the same message is read once, and limits stop requests', async () => {
  const { g, calls } = await gemini(() => answer('{"means":"x","who":"me","want":"misal","type":"south"}'), { daily: 3, perMinute: 2 });
  const a = new Agents(g); await a.listen('misal khana hai', { known: [], otherNames: [] }); await a.listen('misal khana hai', { known: [], otherNames: [] }); assert.equal(calls.length, 1);
  await g.ask(hi); await assert.rejects(g.ask(hi), /minute/); assert.equal(calls.length, 2); assert.equal(g.on, true);
  g.recent = []; await g.ask(hi); g.recent = []; await assert.rejects(g.ask(hi), /day/); assert.equal(g.on, false); await g.check(); assert.equal(g.on, false); assert.match(g.problem, /3 Gemini requests/); assert.equal(calls.length, 3);
});

test('the day count survives a restart', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sc-')), 'data', 'u.json');
  const { g } = await gemini(() => answer('ok'), { file, daily: 1 }); await g.ask(hi);
  const again = await gemini(() => answer('ok'), { file, daily: 1 }); assert.equal(again.g.on, false);
  fs.writeFileSync(file, '{"day":"2020-01-01","count":99}'); assert.equal((await gemini(() => answer('ok'), { file, daily: 1 })).g.on, true);
});

test('refusals: wait, stop for the day, switch model, or give up on a bad key', async () => {
  let { g, calls } = await gemini(() => refuse(429, { details: [{ retryDelay: '31s' }] })); await assert.rejects(g.ask(hi)); await g.check(); assert.equal(g.on, false); assert.equal(calls.length, 1, 'no retry');
  g.pausedTo = 0; await g.check(); assert.equal(g.on, true);
  ({ g } = await gemini(() => refuse(429, { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProject' }] }] }))); await assert.rejects(g.ask(hi)); g.pausedTo = 0; await g.check(); assert.match(g.problem, /used up/);
  ({ g, calls } = await gemini((n) => (n === 1 ? refuse(404) : answer('ok')))); await assert.rejects(g.ask(hi)); await g.check(); await g.ask(hi); assert.match(calls[1].url, /3\.5-flash-lite/);
  ({ g } = await gemini(() => refuse(400, { message: 'API key not valid.' }))); await assert.rejects(g.ask(hi)); await g.check(); assert.match(g.problem, /refused the API key/);
  ({ g } = await gemini(() => { throw new TypeError('fetch failed'); })); await assert.rejects(g.ask(hi)); assert.equal(g.on, false);
  ({ g } = await gemini(() => answer('ok'), { key: '' })); assert.match(g.problem, /GEMINI_API_KEY/);
});
