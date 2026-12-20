import test from 'node:test';
import assert from 'node:assert/strict';
import { Rooms } from '../src/rooms.js';
import { findOptions, findFaster } from '../src/engine.js';
import { makeSampleProvider } from '../src/providers/sample.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const needs = (o) => ({ budget: 400, diet: 'veg', protein: false, cravings: [], avoid: [], wishes: [], mode: 'order', ...o });

function setup(loads) {
  const provider = makeSampleProvider({ loads }), room = new Rooms(provider, { pace: 0 }).create();
  const add = (n, o) => { const m = room.join(n); m.sockets.add({ readyState: 1, send() {} }); room.setNeeds(m, needs(o)); return m; };
  return { room, loads, a: add('Asha', { cravings: ['south'] }), b: add('Kabir', { diet: 'nonveg', cravings: ['south'] }) };
}

test('rush adds to the time shown and pushes an outlet down the list', async () => {
  const people = [{ id: 'p', name: 'P', needs: needs({ cravings: ['south'] }) }];
  const calm = await findOptions(makeSampleProvider({ loads: {} }), people);
  assert.equal(calm.options[0].id, 'f5');
  const busy = await findOptions(makeSampleProvider({ loads: { f5: 72 } }), people);
  assert.ok(busy.options.every((o) => o.id !== 'f5')); assert.match(busy.moved.name, /Ghee Roast/); assert.ok(busy.moved.eta > 80);
});

test('a rushed winner gets a faster offer that keeps diets and budgets, and the group votes on it', async () => {
  const { room, loads, a, b } = setup({}); await wait(30);
  const o = room.proposal.options.find((x) => x.id === 'f5');
  loads.f5 = 40; await room.refreshLoad(); assert.equal(o.load.level, 'rush');
  room.vote(a, 'f5'); room.vote(b, 'f5'); await wait(20);
  const p = room.plan; assert.ok(p.alt.option.restaurant.eta <= p.option.restaurant.eta - 12);
  for (const l of p.alt.option.lines) { const m = room.members.get(l.memberId); assert.ok(l.share <= m.needs.budget); assert.ok(m === b || l.dish.veg); }
  const name = p.alt.option.restaurant.name;
  room.pay(a, { upi: 'asha@okbank' });
  room.switchVote(a); assert.equal(p.option.id, 'f5'); room.switchVote(b);
  assert.equal(p.option.restaurant.name, name); assert.equal(p.split.reduce((s, x) => s + x.amount, 0), p.option.bill.total);
});

test('the queue is checked again before ordering', async () => {
  const { room, loads, a, b } = setup({}); await wait(30);
  const id = room.proposal.options[0].id; room.vote(a, id); room.vote(b, id); room.pay(a, { upi: 'asha@okbank' });
  loads[id] = 48; await room.place(a);
  assert.equal(room.plan.ref, null); assert.ok(room.plan.late); assert.match(room.messages.at(-1).text, /busier/);
  await room.place(a, { anyway: true }); assert.ok(room.plan.ref);
});

test('orders from one room slow the outlet for the next', async () => {
  const p = makeSampleProvider({ loads: {} });
  const before = (await p.get_outlet_load()).f5.extra;
  for (let i = 0; i < 6; i++) await p.place_food_order('f5', 4, 30);
  assert.ok((await p.get_outlet_load()).f5.extra >= before + 15);
});

test('across a whole day there is real variety, and no silly waits', async () => {
  const seen = { calm: 0, busy: 0, rush: 0 };
  for (let m = 0; m < 1440; m += 15) {
    const l = Object.values(await makeSampleProvider({ now: () => new Date(Date.UTC(2026, 11, 20, 0, m)) }).get_outlet_load());
    l.forEach((x) => { seen[x.level]++; assert.ok(x.extra >= 0 && x.extra <= 75); });
    assert.ok(l.some((x) => x.level !== 'rush'), 'somewhere to go at minute ' + m);
  }
  assert.ok(seen.calm > 100 && seen.busy > 60 && seen.rush > 40, JSON.stringify(seen));
});
test('findFaster says nothing when nothing is faster', async () => {
  const people = [{ id: 'p', name: 'P', needs: needs({}) }], provider = makeSampleProvider({ loads: {} });
  const { options } = await findOptions(provider, people);
  assert.equal(await findFaster(provider, people, options.sort((a, b) => a.restaurant.eta - b.restaurant.eta)[0]), null);
});
test('demo mode makes the winner busy right after the vote', async () => {
  const room = new Rooms(makeSampleProvider({ loads: {}, demoRush: true }), { pace: 0 }).create();
  const m = room.join('Asha'); m.sockets.add({ readyState: 1, send() {} }); room.setNeeds(m, needs({})); room.suggest(); await wait(20);
  room.vote(m, room.proposal.options[0].id); await wait(20);
  assert.equal(room.plan.option.load.level, 'rush'); assert.ok(room.plan.alt); assert.equal(room.messages.at(-1).agent, 'dispatcher');
});
