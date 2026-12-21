import { randomInt, randomUUID } from 'node:crypto';
import { parseNeeds, parseIntent, isHinglish, aboutOthers, leftover, worthListening, CRAVINGS, WISHES } from './parser.js';
import { findOptions, explainMiss, swapsFor, applySwap, allocate, withLoad, findFaster } from './engine.js';
import { Agents, ROSTER } from './agents/index.js';
import { say, list } from './lines.js';
import { dressUp } from './persona.js';
import { readMood } from './mood.js';
import { gather } from './lookup.js';
import { LIMITS } from './limits.js';
import { BOT } from '../lib/constants.js';
import { poolView } from './pool.js';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
export const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
export const validCode = (code) => code.length === 6 && [...code].every((c) => ALPHABET.includes(c));
// Work that carries on after the call that started it. A server waits for all of it (idle) before saving the room.
const ASYNC = ['gauge', 'tryPlace', 'listen', 'reply', 'suggest', 'miss', 'recommend', 'settleTie', 'reroute', 'recheck', 'refreshLoad', 'crowd', 'book', 'place'];
export const STAGES = [['Order accepted', 0], ['Kitchen is cooking', 0.12], ['Rider picked it up', 0.5], ['Almost there', 0.82], ['Delivered', 1]];
const ASKING = /\?|\b(mil(?:ega|egi|enge|ta|ti|te)|available|kya|kaun\w*|kon\w*|kis\w*|kahan|kidhar|kitn[aie]|kab|kyu\w*|kaise|kaisa|kaisi|which|what|where|when|how|why|who|whose|is|are|can|does|do you|tell|batao|bata|suna\w*|joke|compare|better)\b/i;
const WANTING = /\b(mujhe|chahiye|khaunga|khaungi|lunga|lungi|khana hai|khani hai|i want|i need|i'?ll have|i'?m|my budget is|mera budget \d+)\b/i;
const OPPOSITE = { spicy: 'mild', mild: 'spicy', cheap: 'fancy', fancy: 'cheap' };
// Things people say instead of tapping: start over, or show a card again at the bottom of the chat.
const REOPEN = /\b(re-?open\w*|open (?:the )?vot\w*|vot(?:e|ing) (?:dobara|phir se|again|wapas)|(?:dobara|phir se) vot\w*|start (?:the )?voting|voting (?:shuru|khol\w*|start)|next (?:meal|order)|new order|agla (?:order|khana)|naya order)\b/;
const RESEND = /\b(resend|send (?:it |that |the )?again|show|dikha\w*|bhej\w*|dobara|phir se|wapas|again)\b/, CARD = /\b(payments?|pay|upi|qr|plan|card|order|bill|options?|votes?|voting|widget|split|hisaab|hisab)\b/;
const ART = { chinese: 'noodles', south: 'dosa', north: 'thali', rolls: 'roll', healthy: 'bowl' }; // dish tag → plate drawing
export const MAX_PEOPLE = 20;
const COLORS = ['#B4380A', '#0F7A52', '#6A3FB5', '#1763A6', '#A3245E', '#7A5B00', '#2F6B73', '#8A3FA0'];
const DIETS = ['veg', 'nonveg', 'jain'], MODES = ['order', 'out', 'either'];
const UPI = /^[\w.-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,30}$/;
const UPI_IN = /(?:^|\s)([\w.-]{2,64}@(?!split)[a-zA-Z][a-zA-Z0-9]{1,30})(?=\s|$)/i;
const emptyNeeds = () => ({ budget: null, diet: null, protein: false, cravings: [], foods: [], avoid: [], wishes: [], mode: 'either' });
export const cleanName = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);

export class UserError extends Error {}

export class Room {
  constructor(code, provider, { pace = 1, agents = new Agents(null), channels = null, host = null, db = null } = {}) {
    this.db = db; this.channels = channels; this.host = host; this.name = null; this.nick = null; this.mood = null; this.moodRun = 0; this.taps = new Set(); this.told = new Set(); // host: 'telegram' or 'preview' when the chat lives elsewhere
    this.agents = agents; this.crew = {}; this.listening = 0;
    this.code = code; this.provider = provider; this.pace = pace;
    this.members = new Map(); this.messages = []; this.proposal = null; this.plan = null;
    this.shown = new Set(); this.autoRan = false; this.run = 0; this.thinking = false; this.touched = Date.now();
    this.jobs = new Set(); for (const k of ASYNC) { const f = this[k]; this[k] = (...a) => this.track(f.apply(this, a)); }
  }
  /** One model call from this group's budget. Without budget the agents still answer, from the instant reader. */
  canAsk() { const [max, secs] = LIMITS.aiPerRoom, now = Date.now(); if (!this.ai || now - this.ai.at > secs * 1000) this.ai = { at: now, n: 0 }; return ++this.ai.n <= max; }
  track(p) { this.jobs.add(p); const done = () => this.jobs.delete(p); p.then(done, done); return p; }
  async idle() { while (this.jobs.size) await Promise.allSettled([...this.jobs]); }

  // ---- people ----
  join(name, token) {
    this.touched = Date.now();
    for (const m of this.members.values()) if (token && m.token === token) return m;
    name = cleanName(name);
    if (!name) throw new UserError('Enter your name to join.');
    if (this.members.size >= MAX_PEOPLE) throw new UserError(`This room is full (${MAX_PEOPLE} people).`);
    const taken = new Set([...this.members.values()].map((m) => m.name.toLowerCase()));
    let unique = name; for (let i = 2; taken.has(unique.toLowerCase()); i++) unique = `${name} ${i}`;
    const used = [...this.members.values()].map((m) => m.color);
    const m = { id: randomUUID().slice(0, 8), token: randomUUID(), asked: null, name: unique, needs: emptyNeeds(), sockets: new Set(),
      color: COLORS.find((c) => !used.includes(c)) ?? COLORS[this.members.size % COLORS.length] };
    const first = this.members.size === 0;
    this.members.set(m.id, m); dressUp(m, [...this.members.values()]);
    if (first) this.name = this.revived ?? `${m.name}’s group`;
    // The same key comes back after a server restart, so two tabs of one person stay one person.
    if (/^[0-9a-f-]{36}$/.test(token ?? '')) m.token = token;
    this.db?.member(this, m);
    if (this.host) return m;
    if (first && this.revived) { this.name = this.revived; this.note('This group was brought back. Votes and orders have been reset.'); return m; }
    if (first) this.bot(`Hi! Share the room code so your friends can join. Everyone sets a budget and diet, then I look for food that works for the whole group.`, { re: m });
    else {
      this.note(`${m.name} joined`);
      if (this.plan) this.bot('A plan is already locked. Reopen voting if you want to be counted in.', { re: m });
    }
    return m;
  }
  leave(id) {
    const m = this.members.get(id); if (!m) return;
    this.members.delete(id); this.db?.left(this, m); this.note(`${m.name} left`); this.gauge();
    if (this.proposal && !this.plan) {
      if (this.proposal.eaters.includes(id)) { this.proposal = null; this.schedule(); } else { delete this.proposal.votes[id]; this.tally(); }
    } else this.schedule();
    this.push();
  }
  removeOffline(by, id) {
    const m = this.members.get(id);
    if (!m || m.sockets.size) throw new UserError('You can only remove people who have gone offline.');
    this.leave(id);
  }
  rename(m, name) { name = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 30); if (!name) throw new UserError('Enter a group name.'); if (name === this.name) return; this.name = name; this.db?.room(this); this.note(`${m.name} named the group “${name}”`); this.push(); }
  ready(m) { return m.needs.budget !== null && m.needs.diet !== null; }
  get eaters() { return [...this.members.values()].filter((m) => this.ready(m)); }
  get waiting() { return [...this.members.values()].filter((m) => !this.ready(m) && m.sockets.size); }

  // ---- messages ----
  post(msg) {
    const full = { id: randomUUID().slice(0, 8), at: Date.now(), ...msg };
    this.messages.push(full);
    if (this.messages.length > 400) this.messages.shift();
    for (const m of this.members.values()) if (!full.to || full.to === m.id) this.send(m, { type: 'message', message: full });
    if (!full.streaming) { this.db?.message(this, full); this.taps.forEach((f) => f(full)); }
    return full;
  }
  /** Group messages use Hinglish once at least half of the people chatting do. */
  get hi() { const spoke = [...this.members.values()].filter((m) => m.hi !== undefined); return spoke.length > 0 && spoke.filter((m) => m.hi).length * 2 >= spoke.length; }
  /** Run one agent's job, showing it as busy and recording how long it took. */
  async work(agent, job) {
    const c = (this.crew[agent] ??= { busy: 0 }); c.busy++; this.push();
    const t = Date.now();
    try { return await job(); } finally { c.busy--; c.ms = Date.now() - t; this.push(); }
  }
  /** `re` is the person being answered. Without it, the message is for the whole group. */
  bot(text, { re, ...extra } = {}) {
    re ??= this.members.size === 1 ? [...this.members.values()][0] : null;
    return this.post({ kind: 'bot', text, mention: re ? { id: re.id, name: re.name } : { id: 'all', name: 'everyone' }, ...extra });
  }
  /** Grow or finish a message that is still being written. */
  stream(msg, text, done = false) {
    msg.text = text; if (done) { delete msg.streaming; this.db?.message(this, msg); this.taps.forEach((f) => f(msg)); }
    this.onChange?.();
    for (const m of this.members.values()) if (!msg.to || msg.to === m.id) this.send(m, { type: 'stream', id: msg.id, text, done });
  }
  note(text) { this.post({ kind: 'note', text }); }
  send(m, data) { const s = JSON.stringify(data); for (const ws of m.sockets) if (ws.readyState === 1) ws.send(s); }
  history(id) { return this.messages.filter((x) => !x.to || x.to === id); }

  // Everything here is shared: the group sees each person's budget and tastes as they change.
  view(me) {
    const people = [...this.members.values()].map((m) => {
      return { id: m.id, name: m.name, color: m.color, persona: m.persona, online: m.sockets.size > 0, ready: this.ready(m), needs: m.needs };
    });
    const p = this.proposal;
    const proposal = p && { id: p.id, votes: p.votes, needed: this.majority(), eaters: p.eaters, pick: p.pick ?? null, options: p.options.map(({ menu, coupons, fees, score, calmScore, ...o }) => o) };
    return { code: this.code, name: this.name, nick: this.nick, mood: this.mood, news: this.channels?.news([...this.members.values()]) ?? [], me: { id: me.id, needs: me.needs }, people, proposal, plan: this.planView(), pool: this.poolRow ? poolView(this.poolRow, this.code) : null, tables: this.tables ?? [], thinking: this.thinking, source: this.provider.label,
      model: this.agents.model, cloud: !!this.agents.cloud, crew: Object.entries(ROSTER).map(([id, [name, does]]) => ({ id, name, does, busy: !!this.crew[id]?.busy, ms: this.crew[id]?.ms ?? null })) };
  }
  push() { this.touched = Date.now(); for (const m of this.members.values()) if (m.sockets.size) this.send(m, { type: 'state', state: this.view(m) }); this.onChange?.(); }

  // ---- needs ----
  /** Put back picks from someone's saved copy, without announcing each one. */
  restoreNeeds(m, n) {
    const patch = {}; for (const k of ['budget', 'diet', 'protein', 'cravings', 'foods', 'avoid', 'wishes', 'mode']) if (n?.[k] !== null && n?.[k] !== undefined) patch[k] = n[k];
    if (!Array.isArray(patch.foods) || !patch.foods.every((f) => f && typeof f === 'object')) delete patch.foods;
    try { this.setNeeds(m, patch, { quiet: true }); } catch { /* a damaged copy: they can pick again */ }
  }
  setNeeds(m, patch, { viaChat = false, late = false, quiet = false } = {}) {
    const n = m.needs, next = { ...n };
    if (patch.budget !== undefined) {
      const b = Math.round(Number(patch.budget));
      if (!(b >= 50 && b <= 10000)) throw new UserError('Budget must be between ₹50 and ₹10,000.');
      next.budget = b;
    }
    if (patch.diet !== undefined) { if (!DIETS.includes(patch.diet)) throw new UserError('Pick veg, non-veg or Jain.'); next.diet = patch.diet; }
    if (patch.protein !== undefined) next.protein = !!patch.protein;
    if (patch.mode !== undefined && MODES.includes(patch.mode)) next.mode = patch.mode;
    const ids = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => x in CRAVINGS))];
    if (patch.avoid !== undefined) next.avoid = viaChat ? [...new Set([...n.avoid, ...ids(patch.avoid)])] : ids(patch.avoid);
    if (patch.cravings !== undefined) {
      next.cravings = ids(patch.cravings);
      const said = (patch.foods ?? n.foods).filter((f) => next.cravings.includes(f.id)).map((f) => ({ id: f.id, word: String(f.word).slice(0, 24) }));
      next.foods = [...new Map(said.map((f) => [f.word, f])).values()].slice(0, 5);
    }
    next.avoid = patch.cravings ? next.avoid.filter((x) => !next.cravings.includes(x)) : next.avoid;
    next.cravings = next.cravings.filter((x) => !next.avoid.includes(x)); next.foods = next.foods.filter((f) => next.cravings.includes(f.id));
    const wish = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => x in WISHES))];
    if (patch.wishes !== undefined) next.wishes = viaChat ? [...new Set([...n.wishes.filter((w) => !wish(patch.wishes).includes(OPPOSITE[w])), ...wish(patch.wishes)])] : wish(patch.wishes);
    const changed = JSON.stringify(next) !== JSON.stringify(n);
    const wasReady = this.ready(m);
    m.needs = next;
    if (changed) { dressUp(m, [...this.members.values()]); this.gauge(); this.db?.needs(this, m); }
    if (quiet) return this.push();
    const hi = !!m.hi, by = { agent: 'listener', re: m };
    if (!changed) { if (viaChat && !late) this.bot(say('same', hi), by); return; }

    const said = this.describe(next);
    if (!this.ready(m)) {
      const missing = [next.diet === null && say('needDiet', hi), next.budget === null && say('needBudget', hi)].filter(Boolean);
      this.bot(say('still', hi, said, missing), by);
    } else this.bot(say(wasReady ? 'updated' : 'ready', hi, said), by);
    if (this.plan) this.bot(say('locked', hi), { re: m });
    else this.schedule();
    this.push();
  }
  describe(n) {
    const names = (a) => a.map((x) => CRAVINGS[x][0].toLowerCase().replace('south indian', 'South Indian').replace('north indian', 'North Indian').replace('chinese', 'Chinese'));
    return [{ veg: 'veg', nonveg: 'non-veg', jain: 'Jain' }[n.diet], n.protein && 'high protein', n.cravings.length && `craving ${list(names(n.cravings))}`,
      n.avoid.length && `no ${list(names(n.avoid))}`, ...n.wishes.map((w) => WISHES[w][0]), { order: 'ordering in', out: 'going out' }[n.mode]].filter(Boolean).join(', ');
  }

  // ---- chat ----
  // The instant reader answers first. Gemma's Listener only steps in for what it
  // couldn't read, so common messages never wait for the model.
  chat(m, text) {
    text = String(text ?? '').trim().slice(0, 500);
    if (!text) return;
    this.post({ kind: 'chat', from: m.id, name: m.name, color: m.color, text });
    const { heard, called, friend } = this.hear(text);
    text = heard;
    if (/[a-z]{2}/i.test(text.replace('@split', ''))) m.hi = isHinglish(text);
    if (friend && !called) return this.push(); // friends talking to each other
    if (called && !text.replace(/@split/g, '').trim()) { this.bot(say('here', m.hi), { agent: 'host', re: m }); return this.push(); }
    // "@chotu sabse sasta biryani kahan hai?" is a question, not an order for biryani.
    const asking = called && ASKING.test(text) && !WANTING.test(text);
    try { if (this.command(m, text.replace(/@split/g, ' ').trim(), asking)) return this.push(); } catch (e) { if (!(e instanceof UserError)) throw e; this.bot(e.message, { re: m }); return this.push(); }
    if (asking && !['find', 'more', 'status', 'crowd'].includes(parseIntent(text))) { this.reply(m, text); return this.push(); }
    const others = [...this.members.values()].filter((x) => x !== m).map((x) => x.name);
    const { needs, unsupported } = parseNeeds(text, { otherNames: others });
    const intent = parseIntent(text);
    if (unsupported.length) this.bot(say('unsupported', m.hi, unsupported), { agent: 'listener', re: m });
    const got = Object.keys(needs).length > 0;
    if (got && !(intent === 'question' && !needs.budget)) this.setNeeds(m, { ...needs, foods: needs.foods }, { viaChat: true });
    const unread = leftover(text).length;
    if (intent === 'question' && !unsupported.length) this.reply(m, text);
    else if (intent && intent !== 'mention') this.act(intent, m, text);
    else if (this.agents.on && !unsupported.length && !aboutOthers(text, others) && worthListening(text) && unread >= (got ? 2 : 1) && this.listening < 3 && this.canAsk()) this.listen(m, text, needs, others, intent);
    else if (intent === 'mention' && !got && !unsupported.length) this.reply(m, text);
    this.push();
  }
  // ---- things people can say instead of tapping, so the agent works in any chat app ----
  /** Any @name that isn't someone here calls the bot, and becomes its name in this group. */
  hear(text) {
    const who = [...this.members.values()].flatMap((m) => [m.name, m.name.split(' ')[0], m.persona?.name, m.persona?.name.replace(/ /g, '')].filter(Boolean).map((n) => [n.toLowerCase(), m.name])).sort((a, b) => b[0].length - a[0].length);
    let called = false, friend = false;
    const heard = text.replace(/(^|[\s(,])@(?=[\p{L}\p{N}_])/gu, '$1\u0001').split('\u0001').map((part, i) => {
      if (!i) return part;
      const low = part.toLowerCase(), hit = who.find(([n]) => low.startsWith(n) && !/[\p{L}\p{N}_]/u.test(part[n.length] ?? ' '));
      if (hit) friend = true;
      if (hit) return hit[1] + part.slice(hit[0].length);
      const word = part.match(/^[\p{L}\p{M}\p{N}_-]+/u)[0];
      if (/^(everyone|all|sab|sabhi|here)$/i.test(word)) return part;
      if (this.host === 'telegram' && word !== 'split') return '@' + part; // there, @names are real accounts
      called = true;
      return '@split' + part.slice(word.length);
    }).join('');
    return { heard, called, friend };
  }
  command(m, text, asking = false) {
    const t = ` ${text.toLowerCase().replace(/[,!?।]+/g, ' ').replace(/\s+/g, ' ').trim()} `, p = this.plan, opts = this.proposal?.options;
    const pick = t.match(/^ (?:vote |option |no\.? )*(?:for )?([1-9])(?: wala| wali| pe| ko| done| final| please)* $/);
    if (opts && !p && pick) { const o = opts[pick[1] - 1]; if (!o) throw new UserError(`There are ${opts.length} options. Say a number from 1 to ${opts.length}.`); this.say(m, o); return true; }
    if (opts && !p && /\b(order (?:kar ?do|kar de|laga do|place|now)|place (?:the |my )?order|confirm (?:the )?order)\b/.test(t)) { this.bot(say('voteFirst', this.hi), { agent: 'host', re: m }); return true; }
    if (p) {
      const upi = text.match(UPI_IN)?.[1];
      if (upi && !p.payer) { const total = p.option.kind === 'dineout' ? text.replace(upi, '').replace(/,/g, '').match(/\d{2,6}/)?.[0] : undefined; this.pay(m, { upi, total }); return true; }
      if (p.alt && !p.ref && /\b(switch|badal (?:do|lo)|change (?:it|kar do))\b/.test(t)) { if (!p.alt.votes[m.id]) this.switchVote(m); return true; }
      if (p.split && p.payer.id !== m.id && !p.paid[m.id] && /\b(paid|pay kar diya|(?:paise|payment) (?:bhej|de|kar) (?:diye|diya|di)|bhej diya|payment done)\b/.test(t)) { this.markPaid(m, m.id, text.match(UPI_IN)?.[1]); if (!p.split.every((s) => s.id === p.payer.id || p.paid[s.id])) this.bot(say('gotPaid', m.hi), { re: m }); return true; }
      if (p.ref && p.track && /\b(track|kahan|kidhar|where|status|kab|kitna time|kitni der|aaya|reached)\b/.test(t)) { this.whereIsIt(m); return true; }
      if (p.option.kind === 'order' && !p.ref && /\b(order (?:kar ?do|karo|kar de|laga do|place|now|it|confirm)|place (?:the |my )?order|confirm (?:the )?order)\b/.test(t)) {
        if (!p.payer) this.bot(say('whoPays', this.hi), { agent: 'dispatcher', re: m });
        else this.place(m, { anyway: !!p.late }).catch((e) => { this.bot(e.message, { re: m }); this.push(); });
        return true;
      }
      const at = t.match(/\b(\d{1,2})(?:[:.](\d\d))? ?(am|pm|baje)\b/) ?? (/\b(book|table|slot)\b/.test(t) && t.match(/\b(\d{1,2})(?:[:.](\d\d))?\b/)) ?? t.match(/^ (\d{1,2})[:.](\d\d) $/);
      if (p.option.kind === 'dineout' && !p.ref && (/\b(book|table|slot)\b/.test(t) || (at && (t.trim().split(' ').length <= 3 || /\b(karo|kar ?do|chalega|done|final|fix|lock)\b/.test(t))))) {
        const slot = at && p.option.slots.find((s) => { const [h, mm] = s.time.split(/[: ]/).map(Number); return h === (Number(at[1]) % 12 || 12) && mm === Number(at[2] ?? 0); });
        if (slot) this.book(m, slot.id).catch((e) => { this.bot(e.message, { re: m }); this.push(); }); else this.bot(say('times', m.hi, p.option.slots.map((s) => s.time)), { agent: 'dispatcher', re: m });
        return true;
      }
      return this.again(m, t);
    }
    if (this.again(m, t)) return true;
    const place = this.provider.findPlace?.(text);
    if (place && !asking && !/\b(nahi|mat|not|don'?t|hate|bad|bekar|tha|was)\b/.test(t)) {
      const o = opts?.find((x) => x.id === place.id);
      if (o && /\b(vote|done|final|lock|book|order|mang\w*|chalo|chalte|chalein|yes|haan|pakka|let'?s|le lo|this|wala)\b/.test(t)) { this.say(m, o); return true; }
      if (this.ready(m)) { this.tryPlace(m, place.id); return true; }
    }
    return false;
  }
  /** "reopen voting", "next meal", "show the payment again": do it, or bring the card back to the bottom of the chat. */
  again(m, t) {
    if (t.trim().split(' ').length > 7) return false; // a longer message is about food, not a button
    if (REOPEN.test(t)) {
      if (!this.plan || this.unlock(m)) this.suggest({ by: m });
      else { this.bot(say('cantReopen', this.hi), { re: m }); this.resend(m); }
      return true;
    }
    if (RESEND.test(t) && CARD.test(t)) { this.resend(m); return true; }
    return false;
  }
  /** The plan or the options again, as a new message, so the card shows up at the bottom. */
  resend(m) {
    const p = this.plan, hi = this.hi;
    if (p) {
      const owed = !p.payer ? (p.ref || p.option.kind === 'order' ? say('noPayer', hi) : '')
        : p.split.filter((s) => s.id !== p.payer.id).map((s) => `${s.name} ${p.paid[s.id] ? `paid ${p.payer.name} ₹${s.amount}` : `owes ${p.payer.name} ₹${s.amount} (${p.payer.upi})`}.`).join(' ');
      return this.bot(say('planAgain', hi, p.option.restaurant.name, owed), { plan: p.id, re: m });
    }
    if (this.proposal) return this.bot(say('again', hi), { proposal: this.proposal.id, re: m, agent: 'scout' });
    this.suggest({ by: m });
  }
  /** Everyone has paid back whoever paid. */
  settled() { const p = this.plan; return !!p?.payer && p.split.every((s) => s.id === p.payer.id || p.paid[s.id]); }
  /** A locked plan makes way for a new search when nothing has happened to it yet, or when that meal is over and paid for. */
  unlock(by) {
    const p = this.plan; if (!p) return true;
    if (p.ref && this.settled() && (p.option.kind !== 'order' || p.track?.stage === STAGES.length - 1)) { this.plan = null; this.note(`${by?.name ?? 'Someone'} started the next meal`); this.gauge(); return true; }
    if (!p.ref && !p.busy && !Object.keys(p.paid).length) { this.plan = null; this.note(`${by?.name ?? 'Someone'} wanted something else, so voting is open again`); return true; }
    return false;
  }
  /** A vote made in words. It never un-votes, and it says how many more are needed. */
  say(m, o) {
    if (this.proposal.votes[m.id] !== o.id) this.vote(m, o.id);
    if (!this.plan) { const n = Object.values(this.proposal.votes).filter((v) => v === o.id).length; this.bot(say('voted', m.hi, o.restaurant.name, n, this.majority()), { re: m }); }
  }
  /** Someone named a place, or tapped a deal: check it against everyone and add it to the vote. */
  async tryPlace(m, id) {
    if (this.plan && !this.unlock(m)) { this.bot(say('lockedSearch', this.hi), { re: m }); return this.push(); }
    const people = this.eaters, place = this.provider.outlet?.(id);
    if (!place) throw new UserError('That restaurant isn’t available here.');
    if (!people.length) { this.bot(say('nobody', this.hi), { agent: 'host', re: m }); return this.push(); }
    if (this.proposal?.options.some((o) => o.id === id)) { this.bot(say('already', this.hi, place.name), { agent: 'scout', re: m }); return this.push(); }
    const run = ++this.run, snapshot = people.map((x) => ({ id: x.id, name: x.name, needs: structuredClone(x.needs) }));
    this.thinking = false;
    const res = await this.work('scout', () => findOptions(this.provider, snapshot, { only: id, kind: place.menu ? 'order' : 'dineout' }));
    if (run !== this.run || this.plan) return;
    const o = res.options[0];
    if (!o) { this.bot(say('noFit', this.hi, place.name), { agent: 'scout', re: m }); this.push(); if (!this.proposal) this.schedule(); return; }
    const old = this.proposal, same = old && old.eaters.join() === snapshot.map((p) => p.id).join();
    this.proposal = { id: randomUUID().slice(0, 8), options: [o, ...(same ? old.options.slice(0, 2) : [])], votes: {}, eaters: snapshot.map((p) => p.id) };
    if (same) for (const [k, v] of Object.entries(old.votes)) if (this.proposal.options.some((x) => x.id === v)) this.proposal.votes[k] = v;
    this.bot(say('fits', this.hi, place.name, snapshot.length), { proposal: this.proposal.id, agent: 'scout', re: m }); this.push();
  }

  // ---- the group meter and restaurant news ----
  async gauge() {
    const run = ++this.moodRun, was = this.mood?.level;
    const mood = await readMood(this.provider, [...this.members.values()]).catch((e) => { console.error(e); return null; });
    if (run !== this.moodRun) return;
    this.mood = mood; this.push();
    if (mood?.level === 'clash' && was !== 'clash' && this.members.size > 1 && !this.plan) this.bot(say('clash', this.hi, mood.reasons[0], mood.fits, mood.total), { agent: 'mediator' });
  }
  /** A restaurant just posted. Everyone sees it in the news; the chat hears it only if someone would care. */
  announce(c, p) {
    const live = [...this.members.values()].filter((m) => m.sockets.size);
    if (!live.length) return false;
    const fans = this.channels.fans(c, p, live);
    if (fans.length) this.bot(say('deal', this.hi, c.name, p.title, list(fans.map((m) => m.name), this.hi)), { agent: 'announcer', deal: { channel: c.id, name: c.name, art: c.art, title: p.title, text: p.text, code: p.code }, re: fans.length === 1 ? fans[0] : undefined });
    this.push(); return true;
  }

  // ---- delivery tracking (sped up, since nothing is really being cooked) ----
  startTracking(p, eta) {
    p.track = { at: Date.now(), ms: Math.max(0, 90e3 * this.pace), eta, stage: 0 };
    this.tick();
  }
  /** Announce each delivery stage the clock has passed. Whoever looks at the room next brings it up to date. */
  tick() {
    const p = this.plan, k = p?.track; if (!k) return false;
    const f = k.ms ? (Date.now() - k.at) / k.ms : 1, was = k.stage;
    while (k.stage < STAGES.length - 1 && f >= STAGES[k.stage + 1][1]) { k.stage++; this.bot(say('stage', this.hi, k.stage - 1, p.option.restaurant.name), { agent: 'dispatcher' }); }
    if (k.stage !== was) this.push();
    return k.stage !== was;
  }
  /** When the next stage is due, or null. */
  due() { const k = this.plan?.track; return k && k.stage < STAGES.length - 1 ? k.at + k.ms * STAGES[k.stage + 1][1] : null; }
  whereIsIt(m) {
    const { track: k, option: o } = this.plan, left = Math.max(1, Math.round(k.eta * (1 - Math.min(1, (Date.now() - k.at) / (k.ms || 1)))));
    this.bot(k.stage === STAGES.length - 1 ? say('stage', m.hi, 3, o.restaurant.name) : say('where', m.hi, STAGES[k.stage][0], left), { agent: 'dispatcher', re: m });
  }

  act(intent, by, text = '') {
    if (intent === 'find') this.suggest({ by });
    else if (intent === 'more') this.suggest({ more: true, by });
    else if (intent === 'status') this.status(by);
    else if (intent === 'crowd') this.crowd(by, this.provider.findPlace?.(text));
  }
  async listen(m, text, known, otherNames, intent) {
    const before = structuredClone(m.needs);
    let res = null;
    this.listening++;
    try { res = await this.work('listener', () => this.agents.listen(text, { known, otherNames })); } catch { /* model off or slow: fall through */ } finally { this.listening--; }
    if (!this.members.has(m.id)) return;
    const needs = { ...(res?.needs ?? {}) }, foods = res?.needs.foods;
    // Anything the person changed while the model was thinking stays as they set it.
    for (const k of Object.keys(needs)) if (JSON.stringify(m.needs[k]) !== JSON.stringify(before[k])) delete needs[k];
    if (Object.keys(needs).length) this.setNeeds(m, { ...needs, foods }, { viaChat: true, late: true });
    if (res?.intent === 'question') this.reply(m, text);
    else if (res?.intent) this.act(res.intent, m);
    else if (!Object.keys(needs).length && !Object.keys(known).length) {
      if (intent === 'mention') this.reply(m, text);
      else if (/budget|\b\d{3,4}\b/i.test(text)) this.bot(say('unsure', m.hi), { agent: 'listener', re: m });
    }
    this.push();
  }
  async reply(m, text) {
    const q = text.replace(/@split\w*/gi, '').replace(/\s+/g, ' ').trim(), before = m.asked && Date.now() - m.asked.at < 4 * 60e3 ? m.asked : null;
    if (/\b(joke|chutkula|hasao|make me laugh)\b/i.test(q)) { const l = say('jokes', m.hi), i = (this.joke = ((this.joke ?? Math.floor(Math.random() * l.length)) + 1) % l.length); this.bot(l[i], { agent: 'host', re: m }); return this.push(); }
    let out = null, msg = null, info = null;
    try {
      info = await gather(this, q);
      // "aur sabse mehnga?" only makes sense with the question before it.
      if (before && !info.dishes.length && !info.place && q.split(' ').length <= 7 && /\b(aur|and|what about|wahan|there|it|that|iska|uska|usme|isme|sabse|cheapest|most)\b/i.test(q) && !info.lines.some((l) => l.names.some((n) => n.length > 2 && ` ${q.toLowerCase()} `.includes(` ${n} `)))) info = await gather(this, `${before.q} ${q}`);
    } catch (e) { console.error(e); }
    // The dishes the answer is about, as cards: where each one is, and a button to check that place for the group.
    const dishes = info?.dishes.length && !info.place ? { dishes: info.dishes.slice(0, 4).map((d) => ({ id: d.id, name: d.name, price: d.price, veg: d.veg, art: ART[d.tags[0]] ?? d.tags[0] ?? 'thali', at: d.at, place: d.atId })) } : {};
    const onText = (t) => { if (msg) this.stream(msg, t); else msg = this.bot(t, { agent: 'host', re: m, streaming: true, ...dishes }); };
    if (this.agents.on && this.canAsk()) { try { out = await this.work('host', () => this.agents.answer(q, { hi: !!m.hi, onText, name: BOT, lines: info?.lines, best: info?.best, before })); } catch { /* answer from the facts instead */ } }
    out ??= this.plainAnswer(m, q, info);
    if (this.members.has(m.id)) m.asked = { q, a: out, at: Date.now() };
    if (msg) this.stream(msg, out, true); else this.bot(out, { agent: 'host', re: m, ...dishes });
    this.push();
  }
  /** Without Gemma, or when its answer fails the checks, read the facts out directly. */
  plainAnswer(m, q, info) {
    if (info?.dishes.length) return say('dishes', m.hi, info.dishes.slice(0, 3).map((d) => `${d.name} (${d.at}), ₹${d.price}`));
    const low = q.toLowerCase(), about = info?.lines.filter((l) => l.names.some((n) => n.length > 2 && low.includes(n))).slice(0, 2);
    return about?.length ? about.map((l) => l.text).join(' ') : say('help', m.hi);
  }
  status(by) {
    const w = this.waiting.map((x) => x.name);
    this.bot(w.length ? say('waiting', this.hi, w, this.eaters.length, this.members.size) : say('allIn', this.hi), { agent: 'host', re: by });
  }

  // ---- suggestions ----
  schedule() {
    this.proposal = null; this.shown.clear(); const run = ++this.run; this.thinking = false;
    if (this.plan || this.eaters.length < 2 || this.waiting.length) return;
    // A newer schedule, search or named place bumps `run`, which cancels this one.
    this.track(new Promise((r) => setTimeout(r, 900 * this.pace)).then(() => { if (run === this.run) return this.suggest(); }));
  }
  async suggest({ more = false, by } = {}) {
    this.run++;
    if (this.plan && !this.unlock(by)) return this.bot(say('lockedSearch', this.hi), { re: by });
    const people = this.eaters;
    if (!people.length) return this.bot(say('nobody', this.hi), { agent: 'host', re: by });
    const run = ++this.run;
    if (more && this.proposal) this.proposal.options.forEach((o) => this.shown.add(o.id));
    if (!more) this.shown.clear();
    this.proposal = null; this.thinking = true; this.push();
    const snapshot = people.map((m) => ({ id: m.id, name: m.name, needs: structuredClone(m.needs) }));
    try {
      const [res] = await this.work('scout', () => Promise.all([findOptions(this.provider, snapshot, { exclude: this.shown }), new Promise((r) => setTimeout(r, 1100 * this.pace))]));
      if (run !== this.run) return; // someone changed their picks while we searched
      this.thinking = false;
      if (!res.options.length) {
        if (more && this.shown.size) { this.shown.clear(); this.bot(say('exhausted', this.hi), { agent: 'scout', re: by }); }
        else await this.miss(snapshot, run);
        return;
      }
      const w = this.waiting.map((x) => x.name);
      const { modes, options } = res;
      const hi = this.hi;
      const bits = [say('found', hi, res.checked.food, res.checked.dineout, options.length, snapshot.length)];
      if (modes.order && modes.out) bits.push(say('split', hi, modes.order, modes.out));
      const bestHits = Math.max(...options.map((o) => o.hits));
      if (res.craving && bestHits < res.craving) bits.push(say('partial', hi, bestHits, res.craving));
      if (w.length) bits.push(say('uncounted', hi, w));
      if (res.moved) bits.push(say('moved', hi, res.moved.name, res.moved.eta));
      this.proposal = { id: randomUUID().slice(0, 8), options, votes: {}, eaters: snapshot.map((p) => p.id) };
      this.bot(bits.join(' '), { proposal: this.proposal.id, agent: 'scout', re: by });
      if (options.length > 1) this.recommend();
    } catch (e) {
      if (run !== this.run) return;
      this.thinking = false; console.error(e);
      this.bot(say('failed', this.hi), { agent: 'scout' });
    } finally { if (run === this.run) this.push(); }
  }
  async miss(people, run) {
    const why = await explainMiss(this.provider, people);
    if (run !== this.run) return;
    const by = { agent: 'mediator' };
    if (why.reason === 'diet') return this.bot(say('missDiet', this.hi), by);
    this.bot(people.length === 1 ? say('missSolo', this.hi) : say('missGroup', this.hi, why.raises.length), by);
    for (const r of why.raises) {
      const m = this.members.get(r.id); if (!m) continue;
      this.bot(say('raise', m.hi, why.restaurant, r.to, m.needs.budget), { ...by, re: m, to: r.id, raise: r.to });
    }
  }

  // ---- Matchmaker and Mediator ----
  /** What the choosing agents may say about each option. Everything here is already checked. */
  factSheet(options) {
    const top = (f) => { const v = options.map(f), m = Math.max(...v); return v.filter((x) => x === m).length === 1 ? options[v.indexOf(m)].id : null; };
    const all = (k) => options.every((o) => o.kind === k);
    const perk = { toprated: top((o) => o.restaurant.rating), fastest: all('order') && top((o) => -o.restaurant.eta), saving: all('order') ? top((o) => -o.bill.total) : all('dineout') && top((o) => -o.perHead), near: all('dineout') && top((o) => -o.restaurant.km) };
    const words = { toprated: 'top rated', fastest: 'fastest', saving: 'cheapest', near: 'nearest' };
    return options.map((o) => {
      const perks = Object.keys(perk).filter((k) => perk[k] === o.id), r = o.restaurant;
      const dishes = o.lines?.map((l) => `${this.members.get(l.memberId)?.name} gets ${l.dish.name}`).join(', ');
      const facts = [`${r.name}`, o.kind === 'order' ? `Delivery ${r.eta} min${o.load.level === 'calm' ? '' : ' because of rush'}, ${r.rating ? `rated ${r.rating}` : 'new here'}` : `Dine out ${r.km} km away, rated ${r.rating}, ${r.offPct}% off`, dishes,
        `Wishes met: ${o.met.join(', ') || 'none'}`, o.missed.length > 0 && `Missed: ${o.missed.join(', ')}`, perks.length > 0 && `Good: ${perks.map((k) => words[k]).join(', ')}`].filter(Boolean).join('. ') + '.';
      if (!o.missed.length) perks.push('everyone');
      return { id: o.id, facts, perks, met: o.met.length };
    });
  }
  async choose(role, options, sheet, best) {
    let pick = null;
    if (this.agents.on && this.canAsk()) { try { pick = await this.work(role, () => this.agents.choose(role, sheet, { hi: this.hi, best })); } catch { /* fall back to the score */ } }
    const o = options.find((x) => x.id === pick?.id) ?? [...options].sort((a, b) => b.met.length - a.met.length || b.score - a.score)[0];
    return { o, why: pick?.why };
  }
  async recommend() {
    const p = this.proposal, options = [...p.options], sheet = this.factSheet(options);
    const { o, why } = await this.choose('matchmaker', options, sheet, Math.max(...sheet.map((c) => c.met)));
    if (this.proposal !== p || this.plan) return;
    p.pick = { id: o.id, by: 'Matchmaker' };
    this.bot(why ? say('pick', this.hi, o.restaurant.name, why) : say('pickWhy', this.hi, o.restaurant.name, list(o.met, this.hi)), { agent: 'matchmaker' }); this.push();
  }
  async settleTie() {
    const p = this.proposal; if (!p || this.plan) return;
    const voters = this.voters(), votes = voters.map((m) => p.votes[m.id]);
    if (voters.length < 2 || votes.some((v) => !v)) return;
    const key = JSON.stringify(p.votes); if (p.settled === key) return; p.settled = key;
    const count = (id) => votes.filter((v) => v === id).length, voted = p.options.filter((o) => count(o.id)), max = Math.max(...voted.map((o) => count(o.id)));
    const tied = voted.filter((o) => count(o.id) === max), options = tied.length > 1 ? tied : voted;
    if (options.length < 2) return;
    const { o, why } = await this.choose('mediator', options, this.factSheet(options), 0);
    if (this.proposal !== p || this.plan || JSON.stringify(p.votes) !== key) return;
    p.pick = { id: o.id, by: 'Mediator' };
    this.bot(say('tie', this.hi, o.restaurant.name, why ?? say('tieWhy', this.hi, list(o.met, this.hi))), { agent: 'mediator' }); this.push();
  }

  option(id) {
    const o = this.proposal?.options.find((x) => x.id === id);
    if (!o) throw new UserError('Those options have changed. Check the latest ones.');
    return o;
  }
  voters() { return (this.proposal?.eaters ?? []).map((id) => this.members.get(id)).filter((m) => m?.sockets.size); }
  majority() { return Math.floor(this.voters().length / 2) + 1; }
  vote(m, optionId) {
    if (this.plan) return;
    this.option(optionId);
    if (!this.proposal.eaters.includes(m.id)) throw new UserError('Set your budget and diet first so your vote counts.');
    if (this.proposal.votes[m.id] === optionId) delete this.proposal.votes[m.id]; else this.proposal.votes[m.id] = optionId;
    this.tally(); this.push(); this.settleTie();
  }
  tally() {
    if (!this.proposal || this.plan) return;
    const count = {};
    for (const v of Object.values(this.proposal.votes)) count[v] = (count[v] ?? 0) + 1;
    const win = Object.entries(count).find(([, c]) => c >= this.majority());
    if (win) this.lock(this.option(win[0]), win[1]);
  }
  swaps(m, optionId) {
    const o = this.option(optionId);
    const line = o.lines?.find((l) => l.memberId === m.id);
    if (!line) return [];
    return swapsFor(o, m.id, this.proposal.eaters.map((id) => this.members.get(id)).filter(Boolean)).filter((d) => d.id !== line.dish.id).map(({ id, name, price, veg }) => ({ id, name, price, veg }));
  }
  swap(m, optionId, dishId) {
    const o = this.option(optionId);
    const dish = swapsFor(o, m.id, this.proposal.eaters.map((id) => this.members.get(id)).filter(Boolean)).find((d) => d.id === dishId);
    if (!dish) throw new UserError('That dish would push someone over their cap now. Pick another.');
    applySwap(o, m.id, dish); this.push();
  }

  // ---- plan and split ----
  lock(o, votes) {
    const people = this.proposal.eaters.map((id) => this.members.get(id)).filter(Boolean).map((m) => ({ id: m.id, name: m.name }));
    this.plan = { id: randomUUID().slice(0, 8), option: this.strip(o), people, slot: null, ref: null, seen: o.restaurant.eta, payer: null, split: null, paid: {} };
    this.bot(say('wins', this.hi, o.restaurant.name, votes, o.kind === 'order'), { plan: this.plan.id });
    if (o.load.level === 'rush') this.reroute('rush');
    else if (o.kind === 'order' && this.provider.demoSurge) { this.provider.demoSurge(o.id); this.recheck(); }
  }
  strip({ menu, coupons, fees, score, calmScore, hits, ...rest }) { return structuredClone(rest); }
  /** Phones' clocks differ, so send how far along the order is rather than when it began. */
  trackView() { const p = this.plan; return p?.track ? { ...p, track: { ...p.track, done: Date.now() - p.track.at } } : p; }
  planView() {
    if (!this.plan?.alt) return this.trackView();
    return { ...this.trackView(), alt: { option: this.strip(this.plan.alt.option), votes: this.plan.alt.votes, needed: this.altMajority() } };
  }

  // ---- Dispatcher: rush and rerouting ----
  planVoters() { return this.plan.people.map((p) => this.members.get(p.id)).filter((m) => m?.sockets.size); }
  altMajority() { return Math.floor(this.planVoters().length / 2) + 1; }
  /** Warn about the wait, and offer a faster place that keeps everyone's diet and budget. */
  async reroute(why, grew = 0) {
    const p = this.plan, o = p.option, people = p.people.map((x) => this.members.get(x.id)).filter(Boolean).map((m) => ({ id: m.id, name: m.name, needs: structuredClone(m.needs) }));
    const alt = people.length === p.people.length ? await this.work('dispatcher', () => findFaster(this.provider, people, o)) : null;
    if (this.plan !== p || p.ref || p.option !== o) return;
    p.alt = alt && { option: alt, votes: {} };
    const hi = this.hi, r = o.restaurant, all = alt && alt.met.length + alt.missed.length;
    const bad = o.kind === 'dineout' ? say('rushTable', hi, r.name, o.load.extra) : why === 'later' ? say('later', hi, r.name, r.eta, grew) : say('rush', hi, r.name, r.eta, r.eta - r.usual);
    const fix = !alt ? (o.kind === 'order' ? say('noFaster', hi) : '') : o.kind === 'order' ? say('faster', hi, alt.restaurant.name, alt.restaurant.eta, alt.met.length, all) : say('fasterTable', hi, alt.restaurant.name, alt.met.length, all);
    this.bot(`${bad} ${fix}`.trim(), { agent: 'dispatcher' }); this.push();
  }
  async recheck() {
    const p = this.plan, was = p.option.restaurant.eta;
    withLoad(p.option, await this.provider.get_outlet_load());
    p.seen = p.option.restaurant.eta;
    if (this.plan === p && !p.ref) await this.reroute('later', p.seen - was);
  }
  switchVote(m) {
    const p = this.needPlan(); if (!p.alt || p.ref) throw new UserError('That option is no longer available.');
    if (Object.keys(p.paid).length) throw new UserError('Someone has already paid their share, so the plan can’t change.');
    if (!p.people.some((x) => x.id === m.id)) throw new UserError('Only people in this plan can vote to switch.');
    if (p.alt.votes[m.id]) delete p.alt.votes[m.id]; else p.alt.votes[m.id] = true;
    if (Object.keys(p.alt.votes).length >= this.altMajority()) {
      p.option = this.strip(p.alt.option); p.seen = p.option.restaurant.eta; delete p.alt; delete p.late;
      if (p.payer) p.split = p.people.map((x) => ({ id: x.id, name: x.name, amount: p.option.lines.find((l) => l.memberId === x.id).share }));
      this.bot(say('switched', this.hi, p.option.restaurant.name), { agent: 'dispatcher' });
    }
    this.push();
  }
  /** Keep the times on screen honest while people are deciding. */
  async refreshLoad() {
    const p = this.plan, live = p ? (p.ref || p.option.kind !== 'order' ? [] : [p.option, p.alt?.option].filter(Boolean)) : (this.proposal?.options ?? []).filter((o) => o.kind === 'order');
    if (!live.length) return;
    const loads = await this.provider.get_outlet_load(), before = live.map((o) => o.restaurant.eta).join(), was = p?.option.load.level;
    live.forEach((o) => withLoad(o, loads));
    if (p && this.plan === p && !p.ref && !p.alt && p.option.load.level === 'rush' && was !== 'rush') await this.reroute('rush');
    if (live.map((o) => o.restaurant.eta).join() !== before) { const t = this.touched; this.push(); this.touched = t; }
  }
  async crowd(by, place) {
    const hi = this.hi, now = this.plan ? [this.plan.option] : this.proposal?.options;
    const tell = (o) => (o.kind === 'order' ? `${o.restaurant.name} ${o.restaurant.eta} min${o.load.level === 'calm' ? '' : ` (${o.load.level})`}` : `${o.restaurant.name} ${{ calm: hi ? 'bheed kam' : 'not crowded', busy: 'busy', rush: 'packed' }[o.load.level]}`);
    const text = await this.work('dispatcher', async () => {
      await this.refreshLoad();
      if (now?.length && !place) return say('crowdNow', hi, now.map(tell));
      const [rs, loads] = await Promise.all([this.provider.search_restaurants(), this.provider.get_outlet_load()]);
      if (place?.menu) return say('crowdNow', hi, [tell(withLoad({ kind: 'order', id: place.id, restaurant: rs.find((r) => r.id === place.id) }, loads))]);
      const all = rs.map((r) => withLoad({ kind: 'order', id: r.id, restaurant: r }, loads)).sort((a, b) => a.restaurant.eta - b.restaurant.eta);
      return say('crowdAll', hi, all.slice(0, 3).map(tell), all.filter((o) => o.load.level === 'rush').slice(-2).map(tell));
    });
    this.bot(text, { agent: 'dispatcher', re: by }); this.push();
  }

  needPlan(kind) { if (!this.plan || (kind && this.plan.option.kind !== kind)) throw new UserError('There’s no locked plan for that.'); return this.plan; }
  /** Ordered or booked: clear the table for the next meal, keeping everyone's picks. */
  fresh(m) {
    if (!this.needPlan().ref) throw new UserError('Finish this order first, or reopen voting.');
    this.plan = null; this.note(`${m.name} started the next meal`); this.gauge(); this.suggest();
  }
  reopen(m) {
    const p = this.needPlan();
    if (p.ref) throw new UserError('This plan is already confirmed.');
    if (Object.keys(p.paid).length) throw new UserError('Someone has already paid their share, so voting can’t be reopened.');
    this.plan = null; this.note(`${m.name} reopened voting`); this.suggest();
  }
  async book(m, slotId) {
    const p = this.needPlan('dineout'); if (p.ref || p.busy) return;
    const slot = p.option.slots.find((s) => s.id === slotId); if (!slot) throw new UserError('Pick one of the listed times.');
    p.busy = true;
    try { const { ref } = await this.provider.book_table(); p.slot = slot; p.ref = ref; delete p.alt; } finally { delete p.busy; }
    const free = (slot.table ?? p.people.length) - p.people.length, fee = slot.fee ? ` Booking fee ₹${slot.fee}, ₹${Math.ceil(slot.fee / p.people.length)} each${free > 0 ? `. The table seats ${slot.table}: share the ${free} free seat${free > 1 ? 's' : ''} with another group and it drops` : ''}.` : '';
    this.bot(`Demo booking made: ${p.option.restaurant.name}, ${slot.day.toLowerCase()} at ${slot.time}, table for ${p.people.length}.${fee}${slot.level === 'calm' ? '' : ` It’s ${slot.level === 'rush' ? 'packed' : 'busy'} then, so food may take about ${slot.extra} minutes longer.`} After the meal, whoever pays enters the bill and I’ll split it.`);
    this.push();
  }
  pay(m, { upi, total }) {
    const p = this.needPlan();
    if (p.payer && p.payer.id !== m.id) throw new UserError(`${p.payer.name} is already collecting.`);
    if (Object.keys(p.paid).length) throw new UserError('Someone has already paid, so these details are fixed.');
    if (!p.people.some((x) => x.id === m.id)) throw new UserError('Only people in this plan can collect.');
    if (p.option.kind === 'dineout' && !p.ref) throw new UserError('Book the table first.');
    upi = String(upi ?? '').trim();
    if (!UPI.test(upi)) throw new UserError('Enter a UPI ID like name@okbank.');
    let shares;
    if (p.option.kind === 'order') shares = p.people.map((x) => p.option.lines.find((l) => l.memberId === x.id).share);
    else {
      total = Math.round(Number(total));
      if (!(total >= 1 && total <= 200000)) throw new UserError('Enter the bill total in rupees.');
      shares = allocate(total, p.people.map(() => 1));
    }
    p.payer = { id: m.id, name: m.name, upi };
    p.split = p.people.map((x, i) => ({ id: x.id, name: x.name, amount: shares[i] }));
    const owed = p.split.filter((s) => s.id !== m.id);
    this.bot(owed.length ? `${m.name} is paying. ${list(owed.map((s) => `${s.name} owes ₹${s.amount}`))}.` : `${m.name} is paying.`);
    this.push();
  }
  async place(m, { anyway = false } = {}) {
    const p = this.needPlan('order'); if (p.ref || p.busy) return;
    if (p.payer?.id !== m.id) throw new UserError('Only the person paying can place the order.');
    p.busy = true;
    const r0 = p.option.restaurant;
    try {
      // Last look at the queue: the rush can change between voting and paying.
      const seen = p.seen ?? r0.eta;
      withLoad(p.option, await this.provider.get_outlet_load());
      const eta = p.option.restaurant.eta, grew = eta - seen;
      if (!anyway && grew >= 10) { p.seen = eta; p.late = true; await this.reroute('later', grew); return; }
      p.ref = (await this.provider.place_food_order(p.option.id, p.people.length, eta)).ref; p.due = Date.now() + eta * 60e3; delete p.alt; delete p.late;
    } finally { delete p.busy; }
    this.bot(`Demo order placed with ${p.option.restaurant.name}. A real one would take about ${p.option.restaurant.eta} minutes${p.option.load.level === 'calm' ? '' : ', because the kitchen is busy'}.`); this.startTracking(p, p.option.restaurant.eta); this.push();
  }
  /** `upi`: the ID the money came from, when the person paying back gives it. The payer sees it, to check against their bank. */
  markPaid(m, id, upi) {
    const p = this.needPlan();
    if (!p.split?.some((s) => s.id === id) || id === p.payer.id || (m.id !== id && m.id !== p.payer.id)) throw new UserError('You can’t change that payment.');
    if (upi !== undefined && !p.paid[id]) {
      upi = String(upi ?? '').trim();
      if (m.id !== id) throw new UserError('Only the person paying can add their UPI ID.');
      if (!UPI.test(upi)) throw new UserError('Enter a UPI ID like name@okbank.');
      this.bot(`${m.name} paid ${p.payer.name} ₹${p.split.find((s) => s.id === id).amount} from ${upi}.`, { re: this.members.get(p.payer.id) });
    }
    if (p.paid[id]) delete p.paid[id]; else p.paid[id] = upi || true;
    if (p.split.every((s) => s.id === p.payer.id || p.paid[s.id])) this.bot('Everyone’s marked as paid. All settled.');
    this.push();
  }
}

export class Rooms {
  constructor(provider, opts) { this.map = new Map(); this.provider = provider; this.opts = opts; }
  create(host = null) {
    if (this.map.size >= 2000) throw new UserError('Too many rooms are open right now. Try again later.');
    let code; do code = newCode(); while (this.map.has(code));
    const room = new Room(code, this.provider, { ...this.opts, host }); this.map.set(code, room); return room;
  }
  /** Rooms live in memory, so a restart empties the server. The first person back reopens theirs under the same code. */
  revive(code, group) {
    code = String(code ?? '').toUpperCase(); if (!validCode(code) || this.map.size >= 2000) return null;
    const room = new Room(code, this.provider, this.opts); room.revived = cleanName(group) || 'Our group'; this.map.set(code, room); return room;
  }
  get(code) { return this.map.get(String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')); }
  refreshLoads() { for (const r of this.map.values()) if ([...r.members.values()].some((m) => m.sockets.size)) r.refreshLoad().catch(console.error); }
  sweep(maxIdle = 12 * 3600e3) {
    for (const [c, r] of this.map) if (Date.now() - r.touched > maxIdle && (r.host || ![...r.members.values()].some((m) => m.sockets.size))) this.map.delete(c);
  }
}
