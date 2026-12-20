import test from 'node:test';
import assert from 'node:assert/strict';
import { Rooms } from '../src/rooms.js';
import { Channels } from '../src/channels.js';
import { Telegram } from '../src/bridges/telegram.js';
import { makePreview } from '../src/bridges/preview.js';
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
  const { rooms } = world(); const sent = []; let queue = [];
  const reply = (r) => ({ json: async () => ({ ok: true, result: r }) });
  const bot = new Telegram({ token: 'T', rooms, fetchFn: async (url, o) => {
    const m = url.split('/').at(-1), b = JSON.parse(o.body);
    if (m === 'getMe') return reply({ username: 'SplitBot' });
    if (m === 'getUpdates') { await wait(2); const q = queue; queue = []; return reply(q); }
    sent.push([m, b]); return reply({});
  } });
  await bot.start(); let n = 0;
  const say = (id, first_name, text) => queue.push({ update_id: ++n, message: { chat: { id: -5 }, from: { id, first_name }, text } });
  say(1, 'Asha', '/start'); say(1, 'Asha', 'veg 400 tak ghar pe'); say(2, 'Kabir', '@SplitBot non veg 400 tak ghar pe'); await wait(80);
  assert.match(sent[0][1].text, /I’m SplitCheck/);
  const opts = sent.map(([, b]) => b).find((b) => b.reply_markup); assert.match(opts.text, /1\. .+\n[\s\S]*Reply with a number/);
  const data = opts.reply_markup.inline_keyboard[0][0].callback_data;
  for (const id of [1, 2]) queue.push({ update_id: ++n, callback_query: { id: 'q' + id, from: { id, first_name: 'x' }, data, message: { chat: { id: -5 } } } });
  await wait(40); bot.stop();
  assert.ok(sent.some(([, b]) => /jeet gaya|wins with/.test(b.text ?? ''))); assert.equal(bot.link, 'https://t.me/SplitBot?startgroup=true');
});

test('the try-it preview speaks the same text', async () => {
  const { rooms } = world(); const got = [], ws = { on() {} }, p = makePreview(rooms), reply = (d) => got.push(d.text);
  p(ws, { type: 'preview' }, reply);
  for (const [as, text] of [['Aman', 'veg 400 tak'], ['Riya', 'jain 400 tak'], ['Kabir', 'non veg 400 tak']]) p(ws, { type: 'preview-say', as, text }, reply);
  await wait(40); assert.match(got.join('\n'), /Reply with a number to vote/);
});

test('any funky @name calls the bot, but a friend’s name or funny name does not', async () => {
  const { room, people: [a, b], last } = world('Asha', 'Kabir');
  room.chat(a, 'pizza khana hai, 300 tak, veg'); await wait(5);
  assert.deepEqual(room.hear('@BhukkadBaba kya haal'), { heard: '@split kya haal', called: true, friend: false }); assert.equal(room.nick, 'BhukkadBaba');
  assert.deepEqual(room.hear(`@${a.persona.name} kaha ho`), { heard: 'Asha kaha ho', called: false, friend: true });
  assert.deepEqual(room.hear('@kabir aaja'), { heard: 'Kabir aaja', called: false, friend: true });
  assert.equal(room.hear('pay karo asha@okbank').called, false); assert.equal(room.hear('@everyone jaldi bolo').called, false);
  const n = room.messages.length; room.chat(a, '@Kabir tu kya khayega?'); await wait(15); assert.equal(room.messages.length, n + 1, 'the bot stays out of it');
  room.chat(b, '@छोटू'); assert.match(last(), /here|bolo/); assert.equal(room.messages.at(-1).nick, 'छोटू');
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
