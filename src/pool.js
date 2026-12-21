// Shared tables. A group booked a table bigger than itself (4 people at a 6-seat table) and pays the
// booking fee for every seat. If they allow sharing, any group that fits can join the free seats straight away,
// no request needed, and the fee is split over more people so everyone pays less. Otherwise it stays as it was.
// `row` is one line of the `pools` table. The joining group's room changes at once; the booking group's room
// catches up on its next check-in, so rooms never wait on each other.
import { randomUUID } from 'node:crypto';

/** Seats taken, seats free, and each person's share of the booking fee. `extra` adds people who might join. */
export function numbers(row, extra = 0) {
  const seated = row.host_count + row.guests.reduce((a, g) => a + g.count, 0) + extra;
  return { table: row.table_size, total: row.fee, seated, free: Math.max(0, row.table_size - seated), each: Math.ceil(row.fee / seated) };
}

/** What a room sees about its shared table. */
export function poolView(row, code) {
  return { role: row.host_code === code ? 'host' : 'guest', place: row.place, day: row.slot.day, time: row.slot.time, open: row.open, hostGroup: row.host_group,
    ...numbers(row), guests: row.guests.map(({ group, count }) => ({ group, count })) };
}

/** Shared tables this group could join: enough free seats, the place suits everyone's diet, and the meal plus fee fits each budget. */
export function openTables(rows, room) {
  const people = room.eaters, n = people.length;
  if (!n || room.plan?.ref || people.every((m) => m.needs.mode === 'order')) return [];
  return rows.filter((row) => row.host_code !== room.code && row.open && numbers(row).free >= n
    && people.every((m) => (m.needs.diet !== 'jain' || row.option.restaurant.jain) && m.needs.budget >= row.option.perHead + numbers(row, n).each))
    .map((row) => ({ host: row.host_code, hostGroup: row.host_group, place: row.place, day: row.slot.day, time: row.slot.time, free: numbers(row).free, each: numbers(row, n).each, was: numbers(row).each, perHead: row.option.perHead }))
    .slice(0, 3);
}

/** When the booking is for, from a slot id like "Today-1230" (minutes after midnight, India time). */
export function slotTime(slot, now = new Date()) {
  const [day, mins] = slot.id.split('-'), ist = new Date(now.getTime() + 5.5 * 3600e3);
  const midnight = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 3600e3;
  return new Date(midnight + (day === 'Tomorrow' ? 86400e3 : 0) + Number(mins) * 60e3);
}

/** The joining group takes the shared booking as its own plan. `row` is the table after they joined. */
export function joinPlan(room, row) {
  room.proposal = null;
  room.plan = { id: randomUUID().slice(0, 8), option: row.option, people: room.eaters.map((m) => ({ id: m.id, name: m.name })), slot: row.slot, ref: row.ref, seen: null, payer: null, split: null, paid: {}, pooled: row.host_code };
  room.bot(`You’re sharing ${row.host_group}’s table at ${row.place}, ${row.slot.day.toLowerCase()} at ${row.slot.time}. Your booking is ₹${numbers(row).each} each. After the meal, whoever pays enters your group’s bill and I’ll split it.`, { plan: room.plan.id });
}

/** The group that booked: tell them about each group that joined, once. Returns true if anything changed. */
export function syncHost(room, row) {
  const p = room.plan; if (!p?.pool || !row || row.ref !== p.ref) return false;
  const seen = new Set(p.poolSeen ?? []), fresh = row.guests.filter((g) => !seen.has(g.code));
  for (const g of fresh) { room.bot(`${g.group} (${g.count}) joined your table at ${row.place}. Your booking is now ₹${numbers(row).each} each.`, { plan: p.id }); seen.add(g.code); }
  p.poolSeen = [...seen];
  return fresh.length > 0;
}

/** Has a group joined that the booking group hasn't heard about yet? */
export const poolNews = (room, row) => !!row && !!room.plan?.pool && row.ref === room.plan.ref && row.guests.some((g) => !(room.plan.poolSeen ?? []).includes(g.code));
