// The server side of SplitCheck, built for serverless hosting (Vercel). Nothing lives in memory between requests:
// each request takes a short lock on its room in Postgres, loads it, runs the same Room code as before, and saves it.
// Work that takes longer (searching, the AI agents) finishes after the reply, via `later`, and is saved as it goes,
// so everyone else sees it on their next check-in.
import { randomUUID } from 'node:crypto';
import { Room, UserError, newCode, validCode, cleanName } from './rooms.js';
import { Channels } from './channels.js';
import { Agents } from './agents/index.js';
import { isProd, pickModel } from './agents/pick.js';
import { makeSampleProvider } from './providers/sample.js';
import { makeDb } from './db.js';
import { present, WELCOME } from './bridges/text.js';
import { listen, startPreview } from './bridges/preview.js';
import { relay, take, telegramApi } from './bridges/telegram.js';
import { LIMITS } from './limits.js';
import { joinPlan, openTables, poolNews, slotTime, syncHost } from './pool.js';
import { BOT } from '../lib/constants.js';

export const provider = makeSampleProvider({ demoRush: process.env.DEMO_RUSH === '1' });
const llm = pickModel({ prod: isProd() }), agents = new Agents(llm);
// Connected on first use, so `next build` works without the database.
let conn = null;
const D = () => (conn ??= makeDb()) ?? (() => { throw new Error('Set DATABASE_URL: SplitCheck keeps its rooms in Postgres.'); })();
const sql = (...a) => D().sql(...a);
sql.query = (...a) => D().sql.query(...a);
const LEASE = 90, ONLINE = 12, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BUSY = 'This group is busy for a moment. Try that again.';

/** Up to `max` per `secs` for `key`, counted across every server instance. One query. */
export async function allowAll(key, [max, secs]) {
  const [r] = await sql`insert into limits (key, until, n) values (${key}, now() + make_interval(secs => ${secs}), 1)
    on conflict (key) do update set n = case when limits.until < now() then 1 else limits.n + 1 end,
      until = case when limits.until < now() then excluded.until else limits.until end returning n`;
  if (Math.random() < 0.01) sql`delete from limits where until < now()`.catch(() => {});
  return r.n <= max;
}
const SLOW = 'Too many new groups from your network right now. Wait a while and try again.';
const mayOpen = async (ip, kind = 'newRoom') => { if (!(await allowAll(`${kind}:${ip}`, LIMITS[kind])) || !(await allowAll('newRoomAll', LIMITS.newRoomAll))) throw new UserError(SLOW); };

// Gemini's per-minute and per-day limits, counted across all servers instead of per server.
if (llm.cloud) llm.gate = async () => {
  if (!(await allowAll('gemini:minute', [llm.perMinute, 60]))) throw Object.assign(new Error('minute limit'), { wait: 0 });
  if (!(await allowAll(`gemini:day:${llm.today().day}`, [llm.daily, 90000]))) { llm.today().count = llm.daily; throw Object.assign(new Error('day limit'), { off: true }); }
};

let checked = 0; // the model's status, checked at most every 15 seconds (it never spends a request)
const wake = async () => { if (Date.now() - checked > 15e3) { checked = Date.now(); await llm.check().catch(() => {}); } };

// ---- channels: the ones people made are in Postgres; each server keeps a copy for a few seconds ----
let chans = null, chansAt = 0;
export async function channels() {
  if (!chans || Date.now() - chansAt > 5e3) {
    const rows = await sql`select data from channels`;
    chans = new Channels({ provider, rooms: { map: new Map() }, saved: rows.map((r) => r.data), store: (c) => D().channel(c), db: D() }); chansAt = Date.now();
  }
  return chans;
}

// ---- a room, as stored ----
const KEEP = ['name', 'nick', 'mood', 'moodRun', 'messages', 'proposal', 'plan', 'autoRan', 'run', 'touched', 'revived', 'joke', 'thinking', 'crew', 'online', 'loadsAt', 'ai'];
function dump(r) {
  const s = { code: r.code, host: r.host, told: [...r.told], shown: [...r.shown], members: [...r.members.values()].map(({ sockets, ...m }) => m) };
  for (const k of KEEP) s[k] = r[k] ?? null;
  return s;
}
const here = async (code) => new Set((await sql`select member_id from presence where room_code = ${code} and seen > now() - make_interval(secs => ${ONLINE})`).map((x) => x.member_id));
const touch = (code, id) => sql`insert into presence (room_code, member_id) values (${code}, ${id}) on conflict (room_code, member_id) do update set seen = now()`;
/** `mine`: this request holds the lock, so leftovers from a run that crashed can be cleared. */
async function load(s, mine) {
  const r = new Room(s.code, provider, { agents, channels: await channels(), host: s.host, db: D() });
  for (const k of KEEP) if (s[k] !== null && s[k] !== undefined) r[k] = s[k];
  r.told = new Set(s.told); r.shown = new Set(s.shown);
  const live = s.host ? null : await here(s.code); // people in Telegram and the preview are always here
  r.members = new Map(s.members.map((m) => [m.id, { ...m, sockets: new Set(!live || live.has(m.id) ? [present()] : []) }]));
  if (mine) { r.thinking = false; r.crew = {}; if (r.plan) delete r.plan.busy; }
  await poolRows(r);
  if (s.host === 'preview') listen(r);
  return r;
}
/** The shared table this room is at (booked or joined), and tables it could join. Not saved with the room: read fresh each time. */
async function poolRows(r) {
  const p = r.plan, host = p?.pool ? r.code : p?.pooled;
  if (host) [r.poolRow] = await sql`select * from pools where host_code = ${host}`;
  if (!p?.ref && r.eaters.some((m) => m.needs.mode !== 'order')) r.tables = openTables(await sql`select * from pools where open and at > now() order by at limit 50`, r);
}
/** A new, empty room. Returns its code, or null if the code is taken. */
async function open(host = null, code = newCode(), revived = null) {
  const r = new Room(code, provider, { host }); if (revived) r.revived = revived;
  const rows = await sql`insert into rooms (code, host, state) values (${code}, ${host}, ${dump(r)})
    on conflict (code) do update set state = excluded.state, host = excluded.host where rooms.state is null returning code`;
  return rows.length ? code : null;
}
async function openNew(host) { for (;;) { const code = await open(host); if (code) return code; } }

// ---- the lock ----
async function lock(code, wait) {
  const id = randomUUID();
  for (const end = Date.now() + wait; ; await sleep(150)) {
    const [row] = await sql`update rooms set lock_id = ${id}, lock_until = now() + make_interval(secs => ${LEASE})
      where code = ${code} and state is not null and (lock_until is null or lock_until < now()) returning state, version`;
    if (row) return { id, ...row };
    if (Date.now() >= end) return null;
  }
}
async function save(lk, r, release = false) {
  const [row] = await sql.query(`update rooms set state = $3, name = $4, version = version + 1, updated_at = now(),
    ${release ? 'lock_id = null, lock_until = null' : `lock_until = now() + make_interval(secs => ${LEASE})`} where code = $1 and lock_id = $2 returning version`, [r.code, lk.id, dump(r), r.name]);
  if (!row) console.error(`Room ${r.code} was saved by someone else while this request held it. These changes were dropped.`);
  return row?.version ?? 0;
}

/** Bring a room up to date with the clock and with who is still here. Runs every time a room is loaded under the lock. */
function catchUp(r) {
  const now = [...r.members.values()].filter((m) => m.sockets.size).map((m) => m.id), gone = (r.online ?? []).filter((id) => !now.includes(id) && r.members.has(id));
  r.online = now;
  r.tick();
  if (syncHost(r, r.poolRow)) r.push(); // a group joined our shared table
  if (gone.length) { // what used to happen when a socket closed
    r.tally();
    if (gone.some((id) => !r.ready(r.members.get(id))) && !r.plan && !r.proposal && !r.thinking) r.schedule();
    r.push();
  }
  if (now.length && (r.proposal || (r.plan && !r.plan.ref)) && Date.now() - (r.loadsAt ?? 0) > 30e3) { r.loadsAt = Date.now(); r.refreshLoad().catch(console.error); }
}
/** Has anything changed that only a locked load would notice? */
function stale(r) {
  const now = [...r.members.values()].filter((m) => m.sockets.size).map((m) => m.id).sort().join(), due = r.due();
  return now !== [...(r.online ?? [])].sort().join() || poolNews(r, r.poolRow) || (due !== null && due <= Date.now()) || (!!now && (r.proposal || (r.plan && !r.plan.ref)) && Date.now() - (r.loadsAt ?? 0) > 30e3);
}

/**
 * Lock the room, run `fn(room)`, save, and reply. Whatever the room keeps doing afterwards runs in `later`,
 * saving every few hundred milliseconds, and the lock is released when it's done. Returns null if the room was busy for `wait` ms.
 */
async function withRoom(code, fn, later, { wait = 25e3 } = {}) {
  const lk = await lock(code, wait); if (!lk) return null;
  let r;
  try { await wake(); r = await load(lk.state, true); catchUp(r); } catch (e) { await sql`update rooms set lock_id = null, lock_until = null where code = ${code} and lock_id = ${lk.id}`; throw e; }
  let result, error;
  try { result = await fn(r); } catch (e) { error = e; }
  const ver = await save(lk, r);
  later(async () => {
    let t = null, line = Promise.resolve();
    r.onChange = () => { t ??= setTimeout(() => { t = null; line = line.then(() => save(lk, r)).catch(console.error); }, 400); };
    try { await r.idle(); await r.outbox; } catch (e) { console.error(e); } finally {
      r.onChange = null; clearTimeout(t); await line;
      await save(lk, r, true).catch(console.error); await D().flush();
    }
  });
  if (error) throw error;
  return { r, result, ver };
}

// ---- the web app ----
/** What one person should see: messages after `since`, the text of replies still being written, and the room. */
function frames(r, m, since, open = []) {
  const h = r.history(m.id), i = since ? h.findIndex((x) => x.id === since) : -1;
  const out = (since && i < 0 ? h : h.slice(i + 1)).map((message) => ({ type: 'message', message }));
  for (const id of open) { const x = h.find((y) => y.id === id); if (x && !out.some((o) => o.message?.id === id)) out.push({ type: 'stream', id, text: x.text, done: !x.streaming }); }
  out.push({ type: 'state', state: r.view(m) });
  return out;
}
const enter = (r, m) => { m.sockets.add(present()); r.online = [...new Set([...(r.online ?? []), m.id])]; r.push(); };
// Same 30-message burst and 4 a second as the old socket, kept per person.
function allow(m) { const now = Date.now(), b = m.rate ?? { n: 30, at: now }; b.n = Math.min(30, b.n + (now - b.at) / 250); b.at = now; m.rate = b; if (b.n < 1) return false; b.n--; return true; }

const ACTIONS = {
  chat: (r, m, d) => r.chat(m, d.text),
  needs: (r, m, d) => r.setNeeds(m, d.needs ?? {}),
  find: (r, m, d) => r.suggest({ more: !!d.more }),
  vote: (r, m, d) => r.vote(m, d.option),
  swaps: (r, m, d) => [{ type: 'swaps', option: d.option, dishes: r.swaps(m, d.option) }],
  swap: (r, m, d) => r.swap(m, d.option, d.dish),
  reopen: (r, m) => r.reopen(m),
  book: (r, m, d) => r.book(m, d.slot),
  pay: (r, m, d) => r.pay(m, d),
  place: (r, m, d) => r.place(m, { anyway: d.anyway === true }),
  switch: (r, m) => r.switchVote(m),
  fresh: (r, m) => r.fresh(m),
  rename: (r, m, d) => r.rename(m, d.name),
  try: (r, m, d) => r.tryPlace(m, String(d.id)),
  paid: (r, m, d) => r.markPaid(m, d.id, d.upi),
  remove: (r, m, d) => r.removeOffline(m, d.id),
  leave: (r, m) => r.leave(m.id),
  // Shared tables: the booking group opens or closes its free seats; any group that fits joins them in one tap.
  share: async (r, m, d) => {
    const p = r.needPlan('dineout');
    if (!p.ref) throw new UserError('Book the table first.');
    if (p.pooled) throw new UserError('This is another group’s table, so only they can share it.');
    if (!p.people.some((x) => x.id === m.id)) throw new UserError('Only people at this table can share it.');
    const free = (p.slot.table ?? 0) - p.people.length;
    if (d.open && free < 1) throw new UserError('Your table has no free seats.');
    await sql`delete from pools where host_code = ${r.code} and ref <> ${p.ref}`; // an older meal's table
    [r.poolRow] = await sql`insert into pools (host_code, ref, place, option, slot, at, table_size, fee, host_group, host_count, open)
      values (${r.code}, ${p.ref}, ${p.option.restaurant.name}, ${p.option}, ${p.slot}, ${slotTime(p.slot)}, ${p.slot.table}, ${p.slot.fee}, ${r.name}, ${p.people.length}, ${!!d.open})
      on conflict (host_code) do update set open = excluded.open returning *`;
    p.pool = true;
    r.note(d.open ? `${m.name} let other groups share the ${free} free seat${free > 1 ? 's' : ''}. Anyone who fits can join, and the booking gets cheaper for everyone.` : `${m.name} stopped sharing the table`);
  },
  joinTable: async (r, m, d) => {
    if (r.plan?.ref) throw new UserError('Your group already has a booking.');
    const n = r.eaters.length; if (!n) throw new UserError('Set your budget and diet first.');
    const [row] = await sql`select * from pools where host_code = ${String(d.host ?? '')}`;
    if (!row || !openTables([row], r).length) throw new UserError('That table is full, or no longer shared.');
    // Checked again in the update itself, so two groups can't take the same last seats.
    const [got] = await sql`update pools set guests = guests || ${JSON.stringify([{ code: r.code, group: r.name, count: n }])}::jsonb
      where host_code = ${row.host_code} and open and at > now() and not guests @> ${JSON.stringify([{ code: r.code }])}::jsonb
        and table_size - host_count - (select coalesce(sum((x->>'count')::int), 0) from jsonb_array_elements(guests) x) >= ${n} returning *`;
    if (!got) throw new UserError('Another group just took those seats.');
    if (r.plan) r.note(`${m.name} picked a shared table instead`);
    joinPlan(r, got); r.poolRow = got; r.tables = [];
  },
};
const log = (code, id, d) => { if (d.type !== 'chat' && d.type !== 'swaps' && d.type !== 'poll') { const { type, token, upi, revive, ...data } = d; D().event(code, id, type, data); } }; // keys and UPI IDs stay out
const NO_ROOM = { frames: [{ type: 'no-room', text: 'No room has that code. Check it with whoever shared it, or start a new room.' }] };

/** One request from the web app: { frame, code, token, since, open } → { frames, ver }. `ip` is the caller's address. */
export async function handle({ frame: d, code, token, since, open }, later, ip = 'local') {
  if (!d || typeof d.type !== 'string') return { frames: [] };
  try {
    if (d.type === 'create' || d.type === 'join') return await arrive(d, later, ip);
    code = String(code ?? '').toUpperCase();
    const [row] = await sql`select state, version from rooms where code = ${code}`;
    if (!row?.state) return NO_ROOM;
    const me = row.state.members.find((m) => token && m.token === token);
    if (!me) return { frames: [{ type: 'removed' }] };
    await touch(code, me.id);
    if (d.type === 'poll') {
      let r = await load(row.state, false), ver = row.version;
      if (stale(r)) { const got = await withRoom(code, () => null, later, { wait: 0 }); if (got) ({ r, ver } = got); }
      const m = r.members.get(me.id); if (!m) return { frames: [{ type: 'removed' }] };
      return { frames: frames(r, m, since, open), ver };
    }
    if (!Object.hasOwn(ACTIONS, d.type)) return { frames: [] };
    const got = await withRoom(code, async (r) => {
      const m = r.members.get(me.id); if (!m) return null;
      if (!allow(m)) throw new UserError('Slow down a little.');
      return { m, extra: (await ACTIONS[d.type](r, m, d)) ?? [] };
    }, later);
    if (!got) throw new UserError(BUSY);
    if (!got.result) return { frames: [{ type: 'removed' }] };
    log(code, me.id, d);
    const { m, extra } = got.result;
    return { frames: [...(Array.isArray(extra) ? extra : []), ...(got.r.members.has(m.id) ? frames(got.r, m, since, open) : [])], ver: got.ver };
  } catch (e) {
    if (!(e instanceof UserError)) console.error(e);
    return { frames: [{ type: 'error', text: e instanceof UserError ? e.message : 'Something went wrong. Try that again.' }] };
  }
}

/** Start a room, or join one. A room that's gone can be brought back by the people who were in it. */
async function arrive(d, later, ip) {
  let code;
  if (d.type === 'create') { if (!cleanName(d.name)) throw new UserError('Enter your name to join.'); await mayOpen(ip); code = await openNew(null); }
  else {
    code = String(d.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const [row] = await sql`select state from rooms where code = ${code}`;
    if (!row?.state && !(d.revive && validCode(code) && (await mayOpen(ip), await open(null, code, cleanName(d.revive.group) || 'Our group')))) return NO_ROOM;
  }
  const got = await withRoom(code, (r) => {
    const known = [...r.members.values()].some((x) => d.token && x.token === d.token), m = r.join(d.name, d.token);
    if (!known && d.revive?.needs) r.restoreNeeds(m, d.revive.needs);
    enter(r, m); if (!known && d.revive) r.schedule();
    return m;
  }, later);
  if (!got) throw new UserError(BUSY);
  const m = got.result; await touch(code, m.id); log(code, m.id, d);
  return { frames: [{ type: 'joined', code, token: m.token, shareHost: null, messages: got.r.history(m.id) }, { type: 'state', state: got.r.view(m) }], ver: got.ver };
}

// ---- the "Try it" page ----
const lines = (r) => r.messages.filter((m) => m.plain).map((m) => ({ id: m.id, ...m.plain }));
/** { type: 'preview' } starts a chat; { type: 'preview-say', code, as, text } speaks; { type: 'preview-poll', code } reads. */
export async function preview(d, later, ip = 'local') {
  if (d.type === 'preview') {
    try { await mayOpen(ip, 'newPreview'); } catch { return { lines: [{ id: 'slow', from: BOT, text: 'Too many previews from your network right now. Try again in a while.' }] }; }
    const code = await openNew('preview');
    await withRoom(code, (r) => startPreview(r), later);
    return { code, lines: [{ id: 'hi', from: BOT, text: WELCOME }] };
  }
  const code = String(d.code ?? '').toUpperCase(), [row] = await sql`select state from rooms where code = ${code}`;
  if (row?.state?.host !== 'preview') return { lines: [] };
  if (d.type === 'preview-say') {
    const got = await withRoom(code, (r) => { const m = [...r.members.values()].find((x) => x.name === d.as); if (m) r.chat(m, d.text); }, later);
    if (got) return { lines: lines(got.r) };
  }
  return { lines: lines(await load(row.state, false)) };
}

// ---- Telegram ----
const tg = process.env.TELEGRAM_BOT_TOKEN ? telegramApi(process.env.TELEGRAM_BOT_TOKEN) : null;
let bot = null;
const username = async () => (bot ??= tg && (await tg('getMe').catch(() => null))?.username) ?? null;
export async function telegramLink() { const u = await username(); return u ? `https://t.me/${u}?startgroup=true` : null; }
/** One update from Telegram's webhook. Each Telegram group gets its own room. */
export async function telegram(u, later) {
  const chat = u.callback_query?.message?.chat.id ?? u.message?.chat.id; if (!tg || !chat) return;
  let [row] = await sql`select code from rooms where tg_chat = ${chat}`;
  if (!row) {
    const code = await openNew('telegram');
    try { await sql`update rooms set tg_chat = ${chat} where code = ${code}`; row = { code }; } catch { [row] = await sql`select code from rooms where tg_chat = ${chat}`; } // two first messages at once
  }
  const name = await username();
  await withRoom(row.code, (r) => { relay(r, chat, tg); take(r, u, tg, name); }, later);
}

// ---- restaurant channels ----
export async function channelPost(id, body, later) {
  const ch = await channels(), { follow, who, key, ...post } = body;
  if (follow !== undefined) { const v = ch.follow(id, who, !!follow); await D().flush(); return v; }
  const res = ch.post(id, key, post), c = ch.get(id); await D().flush();
  // Rooms with someone in them right now hear about it, if someone there would care.
  const live = await sql`select distinct p.room_code from presence p join rooms r on r.code = p.room_code where r.host is null and p.seen > now() - make_interval(secs => ${ONLINE})`;
  let reached = 0;
  for (const { room_code: code } of live) { const got = await withRoom(code, (r) => r.announce(c, res.post), later, { wait: 3e3 }).catch(() => null); if (got?.result) reached++; }
  return { ...res, reached };
}
export async function channelCreate(body, ip = 'local') {
  if (!(await allowAll(`newChannel:${ip}`, LIMITS.newChannel))) throw new UserError('Too many new channels from your network. Try again in an hour.');
  const out = (await channels()).create(body); await D().flush(); return out; }
