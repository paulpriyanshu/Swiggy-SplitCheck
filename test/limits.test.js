import test from 'node:test';
import assert from 'node:assert/strict';
import { allowHere, LIMITS } from '../src/limits.js';
import { Rooms } from '../src/rooms.js';
import { Gemini } from '../src/agents/gemini.js';
import { makeSampleProvider } from '../src/providers/sample.js';

test('one address gets its share, then waits; others are not affected', () => {
  const rule = [3, 60], key = 'test:' + Math.random();
  assert.deepEqual([1, 2, 3, 4].map(() => allowHere(key, rule)), [true, true, true, false]);
  assert.equal(allowHere(key + 'b', rule), true);
});

test('a group that uses up its model budget is answered by the instant reader', () => {
  const room = new Rooms(makeSampleProvider({ loads: {} }), { pace: 0 }).create(), [max] = LIMITS.aiPerRoom;
  for (let i = 0; i < max; i++) assert.equal(room.canAsk(), true);
  assert.equal(room.canAsk(), false);
  room.ai.at -= LIMITS.aiPerRoom[1] * 1000 + 1; assert.equal(room.canAsk(), true, 'the budget comes back after the window');
});

test('the shared Gemini limit stops a request before it reaches Google', async () => {
  let sent = 0;
  const g = new Gemini({ key: 'test', fetchFn: async () => { sent++; return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) }; } });
  g.gate = async () => { throw Object.assign(new Error('minute limit'), { wait: 0 }); };
  await g.check();
  await assert.rejects(g.ask([{ role: 'user', content: 'hi' }]), /minute limit/);
  assert.equal(sent, 0); assert.equal(g.on, true, 'only this reply falls back; the model stays on');
});
