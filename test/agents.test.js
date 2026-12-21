import test from 'node:test';
import assert from 'node:assert/strict';
import { ground, honest, Agents } from '../src/agents/index.js';
import { Ollama } from '../src/agents/ollama.js';
import { Rooms } from '../src/rooms.js';
import { makeSampleProvider } from '../src/providers/sample.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('Listener answers keep only what the message says', () => {
  // These are real gemma3:4b slips.
  assert.deepEqual(ground({ who: 'me', budget: 400, want: 'veg', type: 'dessert' }, 'veg food krlunga mai bhi aur under 400').needs, { budget: 400 });
  assert.deepEqual(ground({ who: 'us', diet: 'veg' }, 'Riya toh sirf veg khati hai', { otherNames: ['Riya'] }).needs, {});
  assert.deepEqual(ground({ who: 'me', ask: 'suggest_food' }, 'kal ka match dekha kya'), { needs: {}, intent: null });
  assert.deepEqual(ground({ who: 'me', diet: 'nonveg', budget: 900 }, 'mujhe kuch accha khana hai').needs, {});
  assert.deepEqual(ground({ who: 'me', want: 'misal', type: 'south' }, 'misal khane ka mann hai').needs, { cravings: ['south'] });
});
test('place, wish and letter slips are caught', async () => {
  assert.deepEqual(ground({ who: 'us', place: 'order_in' }, 'aaj cafe mein baithte hai kahin').needs, { mode: 'out' });
  assert.deepEqual(ground({ who: 'me', want: 'chatpata', type: 'chinese', wish: 'quick' }, 'jo bhi ho bas thoda chatpata chahiye').needs, {});
  const say = (t) => new Agents({ on: true, ask: async () => t }).choose('matchmaker', [{ id: 'a', facts: 'Ghee Roast. Rated 4.5.', perks: ['toprated'], met: 2 }, { id: 'b', facts: 'Kathi Corner. Rated 4.2.', perks: [], met: 1 }], { best: 0 });
  assert.equal(await say('A: Kathi Corner has what Paul wants.'), null);
  assert.equal(await say('B: Yeh dono ke liye perfect hai.'), null);
  assert.deepEqual(await say('A: Ghee Roast, it is top rated and has what Paul wants'), { id: 'a', why: 'It is top rated and has what Paul wants.' });
});
test('a reason with a false claim is rejected', () => {
  const facts = 'Tandoor Gully. Delivery 38 min, rated 4.3.';
  assert.ok(!honest('Paul gets chicken, and it offers the quickest delivery.', facts, []));
  assert.ok(honest('Paul gets chicken, and it offers the quickest delivery.', facts, ['fastest']));
  assert.ok(!honest('Sirf 20 min mein aa jayega sab.', facts, ['fastest']));
});

// A stand-in for Ollama that replies from a script.
function fake(reply) {
  const calls = [];
  const fetchFn = async (url, o) => {
    if (url.endsWith('/tags')) return { json: async () => ({ models: [{ name: 'gemma3:4b' }] }) };
    const b = JSON.parse(o.body); calls.push(b);
    if (b.options.num_predict === 1) return { ok: true, json: async () => ({ message: { content: '' } }) }; // warm-up
    const text = await reply(b);
    if (!b.stream) return { ok: true, json: async () => ({ message: { content: text } }) };
    // Ollama sends a line per token; cut them at awkward places, as a network does.
    const bytes = Buffer.from(text.match(/\S+\s*/g).map((w) => JSON.stringify({ message: { content: w } }) + '\n').join('') + '{"done":true}');
    return { ok: true, body: (async function* () { for (let i = 0; i < bytes.length; i += 7) { yield bytes.subarray(i, i + 7); await wait(0); } })() };
  };
  return { llm: new Ollama({ fetchFn }), calls };
}
async function roomWith(reply) {
  const { llm, calls } = fake(reply); await llm.check(); await wait(5); calls.length = 0;
  const room = new Rooms(makeSampleProvider({ loads: {} }), { pace: 0, agents: new Agents(llm) }).create();
  const add = (n) => { const m = room.join(n); m.sockets.add({ readyState: 1, send() {} }); return m; };
  return { room, calls, a: add('Paul'), b: add('Dev') };
}
const role = (b) => (b.format ? 'listener' : b.messages[0].content.match(/Matchmaker|Mediator|helper/)[0]);

test('common Hinglish never waits for the model; odd phrasing goes to the Listener', async () => {
  const { room, calls, a } = await roomWith((b) => (b.format ? '{"means":"x","who":"me","want":"misal","type":"south"}' : 'A: ok'));
  room.chat(a, 'chicken khaunga spicy ho 200 ka budget h mera');
  assert.equal(a.needs.budget, 200); assert.equal(calls.length, 0); assert.match(room.messages.at(-1).text, /ho gaya/);
  room.chat(a, 'misal khane ka mann hai'); await wait(20);
  assert.equal(calls.length, 1); assert.deepEqual(a.needs.cravings, ['south']);
});

test('Matchmaker recommends, Mediator breaks a tie, and lies fall back to facts', async () => {
  const { room, a, b } = await roomWith((q) => (role(q) === 'Mediator' ? 'B: Dev ko yahan paneer mil raha hai.' : 'A: It is 99 percent perfect.'));
  room.chat(a, 'chicken khaunga, 400 tak, ghar pe'); room.chat(b, 'veg, 400 tak, paneer, ghar pe'); await wait(60);
  assert.equal(room.proposal.pick.by, 'Matchmaker');
  const said = room.messages.filter((m) => m.agent === 'matchmaker').at(-1).text;
  assert.ok(!said.includes('99'));
  const [x, y] = room.proposal.options; room.vote(a, x.id); room.vote(b, y.id); await wait(30);
  assert.deepEqual(room.proposal.pick, { id: y.id, by: 'Mediator' }); assert.match(room.messages.at(-1).text, /Dev ko yahan paneer/);
  assert.equal(room.plan, null, 'the Mediator suggests, people decide');
});

test('a slow answer never overwrites what the person changed meanwhile', async () => {
  let go; const gate = new Promise((r) => { go = r; });
  const { room, a } = await roomWith(async () => { await gate; return '{"means":"x","who":"me","want":"misal","type":"south"}'; });
  room.chat(a, 'misal khane ka mann hai'); await wait(5);
  room.setNeeds(a, { cravings: ['pizza'] }); go(); await wait(20);
  assert.deepEqual(a.needs.cravings, ['pizza']);
});

test('everything still works when Ollama dies mid-chat', async () => {
  const { room, a, b } = await roomWith(() => { throw new Error('gone'); });
  room.chat(a, '@split tum kaise kaam karte ho?'); await wait(10);
  assert.match(room.messages.at(-1).text, /Aise batao/); assert.equal(room.agents.on, false);
  room.chat(a, 'veg 300 tak'); room.chat(b, 'jain 300 tak'); await wait(40);
  assert.ok(room.proposal.pick);
});

test('Host answers stream word by word, tagged to the person who asked', async () => {
  const full = 'Sabse accha ₹ coupon apne aap lag jata hai.';
  const { room, b } = await roomWith(() => full);
  const got = []; b.sockets.add({ readyState: 1, send: (s) => { const d = JSON.parse(s); if (d.type === 'stream') got.push(d); } });
  room.chat(b, 'ye coupon kaise lagta hai?'); await room.idle();
  const msg = room.messages.at(-1);
  assert.equal(msg.text, full); assert.deepEqual(msg.mention, { id: b.id, name: 'Dev' }); assert.ok(!msg.streaming);
  assert.ok(got.length > 4); assert.ok(got.every((d) => full.startsWith(d.text))); assert.ok(got.at(-1).done);
});
test('an invented number never reaches the screen', async () => {
  const { room, b } = await roomWith(() => 'Coupon se poore 999 rupaye bachenge aaj.');
  const got = []; b.sockets.add({ readyState: 1, send: (s) => got.push(s) });
  room.chat(b, 'ye coupon kaise lagta hai?'); await room.idle();
  assert.ok(!got.join('').includes('999')); assert.match(room.messages.at(-1).text, /Aise batao/);
});
test('replies tag one person, group news tags everyone', async () => {
  const { room, a, b } = await roomWith(() => 'A: nope 77');
  room.chat(a, 'veg 300 tak'); assert.equal(room.messages.at(-1).mention.name, 'Paul');
  room.chat(b, 'jain 300 tak'); await wait(40);
  assert.equal(room.messages.find((m) => m.proposal).mention.name, 'everyone');
  room.chat(b, 'kuch aur dikhao'); await wait(40);
  assert.equal(room.messages.filter((m) => m.proposal).at(-1).mention.name, 'Dev');
});
test('a price must be said with the dish or person it belongs to', async () => {
  const lines = [{ text: 'Veg Biryani Box at Night Canteen, ₹159.', names: ['veg biryani box', 'night canteen'] }, { text: 'Asha: budget ₹1600.', names: ['asha'] }];
  const ask = (t) => new Agents({ on: true, ask: async () => t }).answer('sasta biryani?', { hi: true, lines });
  assert.ok(await ask('Night Canteen pe Veg Biryani Box sirf ₹159 ka hai!')); assert.ok(await ask('Asha ka budget ₹1,600 hai.'));
  assert.equal(await ask('Asha ka budget ₹159 hai.'), null); assert.equal(await ask('Kahin ₹99 mein mil jayega.'), null);
});
test('a wrong "cheapest" is replaced, and nobody is "ahead" without votes', async () => {
  const lines = [{ text: 'Egg Roll at Kathi, ₹50.', names: ['egg roll', 'kathi'] }, { text: 'Aloo Roll at Kathi, ₹40.', names: ['aloo roll', 'kathi'] }], best = { name: 'Aloo Roll', at: 'Kathi', price: 40 };
  const ask = (t) => new Agents({ on: true, ask: async () => t }).answer('cheapest?', { hi: false, lines, best });
  assert.equal(await ask('That’s the Egg Roll at ₹50.'), null); assert.ok(await ask('The Aloo Roll, just ₹40!'));
});
