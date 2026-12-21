import test from 'node:test';
import assert from 'node:assert/strict';
import { Rooms } from '../src/rooms.js';
import { makeSampleProvider } from '../src/providers/sample.js';
import { numbers, openTables, joinPlan, syncHost, poolNews, slotTime, poolView } from '../src/pool.js';

const row = (o = {}) => ({ host_code: 'HOST01', ref: 'TB1', place: 'Oven & Olive', option: { perHead: 490, restaurant: { name: 'Oven & Olive', jain: true } },
  slot: { id: 'Today-1230', day: 'Today', time: '8:30 PM', table: 6, fee: 600 }, table_size: 6, fee: 600, host_group: 'Asha’s group', host_count: 4, open: true, guests: [], ...o });
function group(...people) {
  const room = new Rooms(makeSampleProvider({ loads: {} }), { pace: 0 }).create();
  for (const [name, needs] of people) room.setNeeds(room.join(name), needs, { quiet: true });
  return room;
}

test('the booking fee is per seat, so sharing the empty ones makes everyone pay less', () => {
  assert.deepEqual(numbers(row()), { table: 6, total: 600, seated: 4, free: 2, each: 150 });
  assert.equal(numbers(row(), 2).each, 100, 'with a couple joining');
  assert.deepEqual(numbers(row({ guests: [{ code: 'G', group: 'x', count: 2 }] })), { table: 6, total: 600, seated: 6, free: 0, each: 100 });
});

test('a table is offered only to groups it fits: seats, diet, budget, and wanting to go out', () => {
  const couple = group(['Riya', { budget: 700, diet: 'jain', mode: 'out' }], ['Kabir', { budget: 700, diet: 'veg', mode: 'either' }]);
  const [t] = openTables([row()], couple);
  assert.deepEqual([t.place, t.free, t.each, t.was], ['Oven & Olive', 2, 100, 150]);
  assert.equal(openTables([row({ open: false })], couple).length, 0, 'not shared');
  assert.equal(openTables([row({ host_count: 5 })], couple).length, 0, 'one seat for two people');
  assert.equal(openTables([row({ option: { perHead: 490, restaurant: { jain: false } } })], couple).length, 0, 'no Jain food');
  assert.equal(openTables([row()], group(['Ira', { budget: 500, diet: 'veg', mode: 'out' }])).length, 0, '₹490 food and ₹100 booking is over ₹500');
  assert.equal(openTables([row()], group(['Om', { budget: 900, diet: 'veg', mode: 'order' }])).length, 0, 'wants to order in');
});

test('joining takes the booking at once, and the booking group hears about it once', () => {
  const couple = group(['Riya', { budget: 700, diet: 'veg', mode: 'out' }], ['Kabir', { budget: 700, diet: 'veg', mode: 'out' }]);
  const joined = row({ guests: [{ code: couple.code, group: couple.name, count: 2 }] });
  joinPlan(couple, joined);
  assert.equal(couple.plan.ref, 'TB1'); assert.equal(couple.plan.pooled, 'HOST01'); assert.equal(couple.plan.people.length, 2);
  assert.match(couple.messages.at(-1).text, /sharing Asha’s group’s table .* ₹100 each/); assert.equal(couple.messages.at(-1).plan, couple.plan.id);
  assert.deepEqual(poolView(joined, couple.code).role, 'guest');

  const host = group(['Asha', { budget: 900, diet: 'veg', mode: 'out' }]);
  host.plan = { id: 'p1', ref: 'TB1', pool: true, option: joined.option, people: [], paid: {} };
  assert.equal(poolNews(host, joined), true);
  assert.equal(syncHost(host, joined), true); assert.match(host.messages.at(-1).text, /joined your table .* now ₹100 each/);
  assert.equal(poolNews(host, joined), false); assert.equal(syncHost(host, joined), false, 'said once');
  assert.equal(syncHost({ ...host, plan: { ...host.plan, ref: 'OLD' } }, joined), false, 'an older booking is ignored');
});

test('a booked time is read back in India time', () => {
  assert.equal(slotTime({ id: 'Today-1230' }, new Date('2026-12-21T06:00:00Z')).toISOString(), '2026-12-21T15:00:00.000Z');
  assert.equal(slotTime({ id: 'Tomorrow-1200' }, new Date('2026-12-21T06:00:00Z')).toISOString(), '2026-12-22T14:30:00.000Z');
});

test('a group gets the smallest table that fits, with a fee for every seat', async () => {
  const p = makeSampleProvider({ loads: {} }), [s] = await p.get_available_slots('d1', 2);
  assert.ok(s, 'd1 has slots'); assert.equal(s.table, 4); assert.equal(s.fee, 4 * 75);
});
