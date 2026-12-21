import test from 'node:test';
import assert from 'node:assert/strict';
import { Rooms } from '../src/rooms.js';
import { Channels } from '../src/channels.js';
import { relay, take } from '../src/bridges/telegram.js';
import { startPreview } from '../src/bridges/preview.js';
import { makeSampleProvider } from '../src/providers/sample.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function world(...names) {
  const provider = makeSampleProvider({ loads: {} }), opts = { pace: 0, channels: null }, rooms = new Rooms(provider, opts);
  const channels = opts.channels = new Channels({ provider, rooms });
  const room = rooms.create(), people = names.map((n) => { const m = room.join(n); m.sockets.add({ readyState: 1, send() {} }); return m; });
  return { provider, rooms, channels, room, people, last: () => room.messages.at(-1).text, see: (m) => room.view(m) };
}

test('what someone types shows up for everyone: budget, dish words, taste and a funny name', async () => {
  const { room, people: [a, b], see } = world('Priyanshu', 'Riya');
  room.chat(a, 'bhai mujhe non spicy chow mein khana hai, 250 tak, veg');
  const p = see(b).people[0];
  assert.deepEqual([p.needs.budget, p.needs.diet, p.needs.foods, p.needs.wishes], [250, 'veg', [{ id: 'chinese', word: 'chowmein' }], ['mild']]);
  assert.equal(p.persona.art, 'chinese'); const was = p.persona.name;
  room.chat(a, 'under 300'); assert.equal(see(b).people[0].persona.name, was, 'the name is stable');
  room.chat(a, 'pizza khaunga'); assert.equal(see(b).people[0].persona.art, 'pizza');
  room.chat(b, 'pizza mujhe bhi chahiye'); assert.notEqual(see(a).people[1].persona.name, see(a).people[0].persona.name);
  room.chat(a, 'spicy chahiye'); assert.deepEqual(a.needs.wishes, ['spicy'], 'the latest word wins');
});

test('the meter turns red when budgets are far apart, and recovers', async () => {
  const { room, people: [a, b] } = world('Asha', 'Kabir');
  room.chat(a, 'veg 300 tak'); room.chat(b, 'veg 350 tak'); await wait(20);
  assert.equal(room.mood.level, 'easy'); assert.equal(room.mood.pool, 650);
  room.chat(a, 'budget 200'); room.chat(b, '1000 ka budget, kuch premium khana hai'); await wait(30);
  assert.equal(room.mood.level, 'clash'); assert.match(room.mood.reasons[0], /Asha has ₹200, Kabir has ₹1000/);
  assert.equal(room.messages.filter((m) => /hard to please|khush karna/.test(m.text)).length, 1);
  room.setNeeds(b, { budget: 250, wishes: [] }); await wait(20); assert.equal(room.mood.level, 'easy');
});

test('a new channel joins the menu search, and its deal reaches people who would like it', async () => {
  const { channels, room, people: [a, b] } = world('Asha', 'Kabir');
  room.setNeeds(a, { diet: 'veg', budget: 400, cravings: ['rolls'], mode: 'order' }); room.setNeeds(b, { diet: 'nonveg', budget: 400, cravings: ['dessert'], mode: 'order' }); await wait(20);
  const { id, key } = channels.create({ name: 'Hostel Frankie Point', cuisine: 'rolls', menu: [{ name: 'Aloo Frankie', price: 80, type: 'veg' }, { name: 'Chicken Frankie', price: 120, type: 'nonveg' }] });
  assert.throws(() => channels.post(id, 'wrong', { kind: 'news', title: 'x' }), /Only the person/);
  const { reached } = channels.post(id, key, { kind: 'deal', pct: 50, cap: 100, min: 100 });
  assert.equal(reached, 1);
  const m = room.messages.at(-1); assert.equal(m.agent, 'announcer'); assert.equal(m.mention.name, 'Asha'); assert.equal(m.deal.code, 'HOSTE50');
  assert.deepEqual(room.view(a).news[0].for, ['Asha']);
  await room.tryPlace(a, id);
  const o = room.proposal.options[0]; assert.equal(o.id, id); assert.equal(o.bill.coupon.code, 'HOSTE50'); assert.ok(o.lines.find((l) => l.memberId === a.id).dish.veg);
  assert.ok(!JSON.stringify(channels.all()).includes(key), 'the posting key never leaves');
  assert.throws(() => channels.create({ name: 'hostel frankie point', cuisine: 'rolls', menu: [{ name: 'x', price: 50 }] }), /already exists/);
});

test('the whole order can be done by typing: name a place, vote, pay, order, track', async () => {
  const { room, people: [a, b], last } = world('Asha', 'Kabir');
  room.chat(a, 'veg 400 tak ghar pe'); room.chat(b, 'non veg 400 tak ghar pe'); await wait(30);
  room.chat(a, 'Kathi Corner se mangwate hai'); await wait(30);
  const i = room.proposal.options.findIndex((o) => o.restaurant.name === 'Kathi Corner'); assert.ok(i >= 0);
  if (!room.proposal.votes[a.id]) room.chat(a, String(i + 1)); room.chat(a, String(i + 1)); assert.equal(Object.keys(room.proposal.votes).length, 1, 'saying it twice keeps the vote');
  room.chat(b, `${i + 1} wala done`); assert.ok(room.plan);
  room.chat(a, 'order kar do'); assert.match(last(), /UPI/);
  room.chat(a, 'main karta hu asha@okbank'); assert.equal(room.plan.payer.name, 'Asha');
  room.chat(b, 'order kar do'); await wait(10); assert.match(last(), /Only the person paying/);
  room.chat(a, 'order kar do'); await wait(40); assert.ok(room.plan.ref); assert.equal(room.plan.track.stage, 4);
  room.chat(b, 'paise bhej diye'); assert.ok(room.plan.paid[b.id]);
  room.fresh(b); await wait(20); assert.equal(room.plan, null); assert.ok(room.proposal);
});

test('a table can be booked by typing a time, but small talk about time books nothing', async () => {
  const { room, people: [a, b] } = world('Asha', 'Kabir');
  room.chat(a, 'veg 600 tak bahar chalte hai'); room.chat(b, 'veg 600 tak bahar'); await wait(30);
  room.chat(a, '1'); room.chat(b, '1'); const t = room.plan.option.slots[0].time;
  room.chat(a, 'main 8 baje tak office se free ho jaunga'); await wait(5); assert.equal(room.plan.ref, null);
  room.chat(a, `table book karo ${t.toLowerCase()}`); await wait(10); assert.equal(room.plan.slot.time, t);
});

test('Telegram: a group chat becomes a room, with vote buttons', async () => {
  const { rooms } = world(), room = rooms.create('telegram'), sent = [], call = async (m, b) => { sent.push([m, b]); return {}; };
  relay(room, -5, call); let n = 0;
  const say = (id, first_name, text) => take(room, { update_id: ++n, message: { chat: { id: -5 }, from: { id, first_name }, text } }, call, 'SplitBot');
  say(1, 'Asha', '/start'); say(1, 'Asha', 'veg 400 tak ghar pe'); say(2, 'Kabir', '@SplitBot non veg 400 tak ghar pe'); await wait(80); await room.outbox;
  assert.match(sent[0][1].text, /I’m Chotu/);
  const opts = sent.map(([, b]) => b).find((b) => b.reply_markup); assert.match(opts.text, /1\. .+\n[\s\S]*Reply with a number/);
  const data = opts.reply_markup.inline_keyboard[0][0].callback_data;
  for (const id of [1, 2]) take(room, { update_id: ++n, callback_query: { id: 'q' + id, from: { id, first_name: 'x' }, data, message: { chat: { id: -5 } } } }, call);
  await wait(40); await room.outbox;
  assert.ok(sent.some(([, b]) => /jeet gaya|wins with/.test(b.text ?? ''))); assert.equal(room.members.size, 2, 'one member per Telegram account');
});

test('the try-it preview speaks the same text', async () => {
  const { rooms } = world(), room = rooms.create('preview'); startPreview(room);
  for (const [as, text] of [['Aman', 'veg 400 tak'], ['Riya', 'jain 400 tak'], ['Kabir', 'non veg 400 tak']]) room.chat([...room.members.values()].find((m) => m.name === as), text);
  await wait(40); assert.match(room.messages.filter((m) => m.plain).map((m) => m.plain.text).join('\n'), /Reply with a number to vote/);
});

test('any funky @name calls the bot, but a friend’s name or funny name does not', async () => {
  const { room, people: [a, b], last } = world('Asha', 'Kabir');
  room.chat(a, 'pizza khana hai, 300 tak, veg'); await wait(5);
  assert.deepEqual(room.hear('@BhukkadBaba kya haal'), { heard: '@split kya haal', called: true, friend: false }); assert.equal(room.nick, null, 'any @name reaches Chotu, and the name stays Chotu');
  assert.deepEqual(room.hear(`@${a.persona.name} kaha ho`), { heard: 'Asha kaha ho', called: false, friend: true });
  assert.deepEqual(room.hear('@kabir aaja'), { heard: 'Kabir aaja', called: false, friend: true });
  assert.equal(room.hear('pay karo asha@okbank').called, false); assert.equal(room.hear('@everyone jaldi bolo').called, false);
  const n = room.messages.length; room.chat(a, '@Kabir tu kya khayega?'); await wait(15); assert.equal(room.messages.length, n + 1, 'the bot stays out of it');
  room.chat(b, '@छोटू'); assert.match(last(), /here|bolo/); assert.equal(room.messages.at(-1).nick, undefined);
});
test('questions are answered from real menus and people, and never change anyone’s picks', async () => {
  const { room, people: [a, b], last } = world('Asha', 'Kabir');
  room.setNeeds(b, { budget: 450, diet: 'nonveg' });
  const was = JSON.stringify(a.needs), ask = async (q) => { room.chat(a, q); await wait(15); return last(); };
  assert.match(await ask('@chotu sabse sasta biryani kahan hai?'), /Veg Biryani Box \(Night Canteen\), ₹159/);
  assert.match(await ask('@chotu Kathi Corner me kya milta hai?'), /Kathi Corner/);
  assert.match(await ask('@chotu Kabir ka budget kitna hai?'), /Kabir: budget ₹450/);
  assert.match(await ask('@chotu sabse zyada protein kisme hai'), /Tandoori Chicken Half/);
  assert.equal(JSON.stringify(a.needs), was); assert.equal(room.plan, null); assert.equal(room.proposal, null);
  room.chat(a, '@chotu mujhe dosa khana hai, 200 tak'); assert.equal(a.needs.budget, 200, 'but it still takes orders');
});

test('after a restart, people bring their group and picks back', async () => {
  const { rooms } = world(), T = (n) => `0000000${n}-0000-4000-8000-000000000000`;
  assert.equal(rooms.revive('NOPE', 'x'), null); assert.equal(rooms.revive('ABC0EF', 'x'), null);
  const r = rooms.revive('ABCDEF', 'Hostel gang'), back = (name, t, needs) => { const m = r.join(name, t); r.restoreNeeds(m, needs); m.sockets.add({ readyState: 1, send() {} }); return m; };
  const a = back('Asha', T(1), { budget: 300, diet: 'veg', cravings: ['pizza'], foods: [{ id: 'pizza', word: 'pizza' }], mode: 'order', wishes: [], avoid: [], protein: false });
  back('Kabir', T(2), { budget: 1e9, diet: 'x', cravings: 'bad', foods: [null] }); // a damaged copy is ignored
  assert.equal(r.name, 'Hostel gang'); assert.equal(a.needs.budget, 300); assert.equal(a.persona.art, 'pizza'); assert.equal(r.join('Asha', T(1)), a, 'same key, same person');
  assert.equal(r.members.size, 2); assert.equal(r.messages.filter((m) => m.kind === 'bot').length, 0);
});

test('paying back can say which UPI ID the money came from, and the payer sees it', async () => {
  const { room, people: [a, b], last } = world('Asha', 'Kabir');
  room.chat(a, 'veg 400 tak ghar pe'); room.chat(b, 'veg 400 tak ghar pe'); await wait(30);
  const o = room.proposal.options.find((x) => x.kind === 'order'); room.vote(a, o.id); room.vote(b, o.id);
  room.pay(a, { upi: 'asha@okbank' });
  assert.throws(() => room.markPaid(b, b.id, 'not a upi'), /UPI ID like/);
  assert.throws(() => room.markPaid(a, b.id, 'asha@okbank'), /Only the person paying/);
  room.markPaid(b, b.id, 'kabir@okaxis');
  assert.equal(room.plan.paid[b.id], 'kabir@okaxis'); assert.match(room.messages.at(-2).text, /Kabir paid Asha ₹\d+ from kabir@okaxis/); assert.match(last(), /All settled/);
  room.markPaid(b, b.id); assert.equal(room.plan.paid[b.id], undefined, 'undo still works');
  room.chat(b, 'paise bhej diye kabir@okaxis se'); assert.equal(room.plan.paid[b.id], 'kabir@okaxis', 'typing it works too');
});

test('a food question shows the dishes and where they are, with a way to check each place', async () => {
  const { room, people: [a, b], last } = world('Asha', 'Kabir');
  room.setNeeds(b, { budget: 400, diet: 'veg' }); room.setNeeds(a, { budget: 400, diet: 'veg' }); await wait(30);
  room.chat(b, '@chotu momos milenge?'); await wait(20);
  const m = room.messages.at(-1); assert.ok(m.dishes?.length, last());
  assert.ok(m.dishes.every((d) => /momos/i.test(d.name) && d.place && d.at && d.price), 'every card is a momos dish with its place');
  room.chat(a, '@chotu pett kharab hai kuch light meal bata'); await wait(20);
  assert.ok(room.messages.at(-1).dishes?.some((d) => d.art === 'bowl'), 'a light meal means healthy dishes');
  assert.equal(b.needs.cravings.length, 0, 'asking never changes picks');
});

test('saying it instead of tapping: reopen voting, show the payment again, next meal', async () => {
  const { room, people: [a, b], last } = world('Asha', 'Kabir');
  room.chat(a, 'veg 400 tak ghar pe'); room.chat(b, 'veg 400 tak ghar pe'); await wait(30);
  const o = room.proposal.options.find((x) => x.kind === 'order'); room.vote(a, o.id); room.vote(b, o.id); assert.ok(room.plan);
  room.chat(a, 'lets reopen the voting'); await wait(30);
  assert.equal(room.plan, null); assert.ok(room.proposal, 'a plan nobody acted on reopens'); assert.ok(room.messages.some((x) => /open again/.test(x.text)));
  room.chat(a, 'options dobara dikhao'); assert.equal(room.messages.at(-1).proposal, room.proposal.id, 'the options card comes back at the bottom');
  const p = room.proposal.options.find((x) => x.kind === 'order'); room.vote(a, p.id); room.vote(b, p.id);
  room.pay(a, { upi: 'asha@okbank' }); await room.place(a);
  room.chat(b, 'reopen voting'); assert.ok(room.plan, 'an order that is placed and unpaid stays'); assert.equal(room.messages.at(-1).plan, room.plan.id); assert.match(last(), /owes Asha ₹\d+ \(asha@okbank\)/);
  room.chat(b, 'resend the payment'); assert.equal(room.messages.at(-1).plan, room.plan.id);
  room.markPaid(b, b.id, 'kabir@okaxis'); room.chat(a, 'next meal'); await wait(30);
  assert.equal(room.plan, null, 'delivered and settled: on to the next meal'); assert.match(room.messages.map((x) => x.text).join('\n'), /started the next meal/);
});
