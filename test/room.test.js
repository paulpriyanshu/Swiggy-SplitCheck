import test from 'node:test';
import assert from 'node:assert/strict';
import { Rooms } from '../src/rooms.js';
import { makeSampleProvider } from '../src/providers/sample.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function setup(...names) {
  const room = new Rooms(makeSampleProvider({ loads: {} }), { pace: 0 }).create();
  const people = names.map((n) => { const m = room.join(n); m.inbox = []; m.sockets.add({ readyState: 1, send: (s) => m.inbox.push(JSON.parse(s)) }); return m; });
  return { room, people };
}

test('chat to needs to vote to split', async () => {
  const { room, people: [a, b, c] } = setup('Asha', 'Kabir', 'Riya');
  room.chat(a, "I'm veg, under 350, craving biryani, order in");
  room.chat(b, 'non-veg 400 max order in'); await wait(20);
  assert.equal(room.proposal, null, 'waits for Riya');
  room.setNeeds(c, { diet: 'jain', budget: 300, mode: 'order' }); await wait(30);
  assert.ok(room.proposal.options.length);
  const id = room.proposal.options[0].id;
  room.vote(a, id); assert.equal(room.plan, null); room.vote(b, id); assert.ok(room.plan);
  room.pay(a, { upi: 'asha@okbank' });
  assert.equal(room.plan.split.reduce((s, x) => s + x.amount, 0), room.plan.option.bill.total);
  assert.throws(() => room.pay(b, { upi: 'kabir@okbank' }));
  assert.throws(() => room.markPaid(b, c.id));
  room.markPaid(b, b.id); room.markPaid(a, c.id);
  assert.match(room.messages.at(-1).text, /settled/);
  await room.place(a); assert.ok(room.plan.ref);
});

test('a cap that blocks the group is raised privately, though budgets are shared', async () => {
  const { room, people: [a, b] } = setup('Asha', 'Kabir');
  room.setNeeds(a, { diet: 'nonveg', budget: 777, mode: 'order' });
  room.setNeeds(b, { diet: 'jain', budget: 60, protein: true, mode: 'order' }); await wait(30);
  assert.equal(room.proposal, null);
  const whisper = room.messages.find((m) => m.to);
  assert.equal(whisper.to, b.id); assert.ok(whisper.raise > 60);
  assert.ok(!JSON.stringify(a.inbox).includes(whisper.text));
  assert.ok(/"budget":777\b/.test(JSON.stringify(b.inbox)), 'everyone sees every budget');
});

test('dineout: book, then split the real bill', async () => {
  const { room, people: [a, b, c] } = setup('A', 'B', 'C');
  for (const m of [a, b, c]) room.setNeeds(m, { diet: 'veg', budget: 600, mode: 'out' }); await wait(30);
  const o = room.proposal.options[0]; assert.equal(o.kind, 'dineout');
  room.vote(a, o.id); room.vote(b, o.id);
  assert.throws(() => room.pay(a, { upi: 'asha@okbank', total: 1000 }));
  await room.book(a, o.slots[0].id); room.pay(a, { upi: 'asha@okbank', total: 1000 });
  assert.deepEqual(room.plan.split.map((s) => s.amount), [334, 333, 333]);
});

test('same token rejoins as the same person; duplicate names are told apart', () => {
  const { room, people: [a] } = setup('Asha');
  assert.equal(room.join('x', a.token), a); assert.equal(room.join('asha').name, 'asha 2');
});
