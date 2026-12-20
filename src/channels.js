// Restaurant channels: each outlet can broadcast deals, dishes and news. A post
// reaches every open room, and is pushed into the chat where someone's taste matches.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { CRAVINGS } from './parser.js';
import { dishFits } from './engine.js';
import { UserError } from './rooms.js';

const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, lo, hi, what) => { const n = Math.round(Number(v)); if (!(n >= lo && n <= hi)) throw new UserError(`${what} must be between ${lo} and ${hi}.`); return n; };
const tagsIn = (text) => Object.entries(CRAVINGS).filter(([, [, re]]) => new RegExp(`\\b(?:${re.source})\\b`).test(text.toLowerCase())).map(([id]) => id);
const ART = { chinese: 'noodles', south: 'dosa', north: 'thali', rolls: 'roll', healthy: 'bowl' };

export class Channels {
  constructor({ provider, rooms, file = null, now = Date.now, db = null }) {
    Object.assign(this, { provider, rooms, file, now, db }); this.map = new Map();
    this.seed(); this.load();
  }
  seed() {
    const t = this.now(), h = 3600e3;
    const add = (id, about, posts) => {
      const o = this.provider.outlet(id);
      this.map.set(id, { id, name: o.name, art: o.art, about, cuisines: o.cuisines, sample: true, followers: new Set(), posts: posts.map((p, i) => ({ id: `${id}-${i}`, at: t - p.ago * h, kind: p.kind, title: p.title, text: p.text, code: p.code ?? null, tags: tagsIn(`${p.title} ${p.text}`) })) });
    };
    add('f1', 'Slow-cooked biryani, sealed and served.', [{ ago: 1, kind: 'deal', title: '50% off biryani, up to ₹100', text: 'On orders above ₹299. Applied for you at checkout.', code: 'DUM100' }, { ago: 26, kind: 'menu', title: 'Paneer Tikka Biryani, ₹259', text: 'High protein, 26 g a plate.' }]);
    add('f2', 'Thin crusts from a wood oven.', [{ ago: 2, kind: 'deal', title: '60% off pizza, up to ₹120', text: 'On orders above ₹249. Applied for you at checkout.', code: 'SLICE60' }, { ago: 30, kind: 'menu', title: 'Jain Paneer Pizza, ₹319', text: 'No onion, no garlic, full cheese.' }]);
    add('f3', 'Smashed, stacked and messy.', [{ ago: 3, kind: 'deal', title: '15% off for your burger crew', text: 'Up to ₹200 on orders above ₹699.', code: 'CREW15' }]);
    add('f4', 'Noodles off the wok, momos off the steam.', [{ ago: 4, kind: 'deal', title: '40% off noodles and momos', text: 'Up to ₹80 on orders above ₹249.', code: 'WOK80' }]);
    add('f5', 'Tiffin all day.', [{ ago: 5, kind: 'menu', title: 'Chicken Ghee Roast with Neer Dosa, ₹269', text: 'Spicy, and 34 g protein.' }]);
    add('f7', 'Meals that count your protein.', [{ ago: 6, kind: 'menu', title: 'Grilled Chicken Power Bowl, ₹269', text: 'Healthy, 42 g protein.' }]);
    add('d2', 'Italian, with a terrace.', [{ ago: 7, kind: 'deal', title: 'Flat 30% off pizza nights', text: 'On the full bill when you book a table here.' }]);
    add('d7', 'Kebabs with a view.', [{ ago: 8, kind: 'deal', title: 'Flat 40% off the rooftop', text: 'North Indian grills, best after sunset.' }]);
  }
  load() {
    if (!this.file) return;
    let saved; try { saved = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return; }
    for (const c of saved) { this.map.set(c.id, { ...c, followers: new Set(c.followers) }); this.provider.addOutlet(c.outlet); }
  }
  save() {
    if (!this.file) return;
    const mine = [...this.map.values()].filter((c) => !c.sample).map((c) => ({ ...c, followers: [...c.followers], outlet: this.provider.outlet(c.id) }));
    try { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file, JSON.stringify(mine, null, 1)); } catch (e) { console.error('Could not save channels:', e.message); }
  }
  get(id) { const c = this.map.get(String(id)); if (!c) throw new UserError('That channel doesn’t exist.'); return c; }
  view(c, who) { const { key, followers, outlet, ...rest } = c; return { ...rest, followers: followers.size, following: !!who && followers.has(who), menu: this.provider.outlet(c.id).menu?.map(({ id, name, price, veg }) => ({ id, name, price, veg })) ?? null }; }
  all(who) { return [...this.map.values()].map((c) => this.view(c, who)).sort((a, b) => (b.posts[0]?.at ?? 0) - (a.posts[0]?.at ?? 0)); }

  /** A new channel brings its menu, so the agents can suggest and order from it straight away. */
  create({ name, about, cuisine, menu }) {
    name = clean(name, 40); if (name.length < 3) throw new UserError('Enter the restaurant’s name.');
    if ([...this.map.values()].some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new UserError('A channel with that name already exists.');
    if ([...this.map.values()].filter((c) => !c.sample).length >= 200) throw new UserError('There are too many channels right now.');
    if (!(cuisine in CRAVINGS)) throw new UserError('Pick what you’re known for.');
    const dishes = (Array.isArray(menu) ? menu : []).slice(0, 30).map((d) => ({ ...d, name: clean(d.name, 50) })).filter((d) => d.name);
    if (!dishes.length) throw new UserError('Add at least one dish, so the agents can suggest you.');
    const made = dishes.map((d) => this.dish(d, cuisine));
    if (new Set(made.map((d) => d.id)).size !== made.length) throw new UserError('Two dishes have the same name.');
    const id = 'c' + randomUUID().slice(0, 7), key = randomUUID(), art = ART[cuisine] ?? cuisine;
    this.provider.addOutlet({ id, name, cuisines: [CRAVINGS[cuisine][0]], art, rating: null, eta: 30, coupons: [], menu: made });
    const c = { id, key, name, art, about: clean(about, 90), cuisines: [CRAVINGS[cuisine][0]], sample: false, followers: new Set(), posts: [] };
    this.map.set(id, c); this.save(); this.db?.event(null, null, 'channel-create', { channel: id, name, cuisine, dishes: made.length });
    return { id, key };
  }
  dish({ name, price, type }, cuisine) {
    name = clean(name, 50);
    return this.provider.makeDish(name, num(price, 10, 5000, 'Prices'), { veg: 'v', nonveg: 'n', jain: 'j' }[type] ?? 'v', [...new Set([cuisine, ...tagsIn(name)])].filter((t) => !['chicken', 'mutton', 'paneer'].includes(t) || name.toLowerCase().includes(t)));
  }
  post(id, key, { kind, title, text, pct, cap, min, dish }) {
    const c = this.get(id), o = this.provider.outlet(id);
    if (!c.key || key !== c.key) throw new UserError('Only the person who made this channel can post to it.');
    if (c.posts.length && this.now() - c.posts[0].at < 8000) throw new UserError('Wait a few seconds between posts.');
    title = clean(title, 70); text = clean(text, 160);
    let code = null;
    if (kind === 'deal') {
      const deal = { pct: num(pct, 5, 80, 'Discount'), cap: num(cap, 10, 2000, 'Maximum discount'), min: num(min || 0, 0, 10000, 'Minimum order') };
      code = `${c.name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'DEAL'}${deal.pct}`;
      o.coupons = [{ code, ...deal }]; // the newest deal replaces the last one
      title ||= `${deal.pct}% off, up to ₹${deal.cap}`; text ||= deal.min ? `On orders above ₹${deal.min}. Applied for you at checkout.` : 'On every order. Applied for you at checkout.';
    } else if (kind === 'menu') {
      const d = this.dish(dish ?? {}, Object.keys(CRAVINGS).find((k) => CRAVINGS[k][0] === c.cuisines[0]));
      if (!d.name) throw new UserError('Enter the new dish’s name.');
      o.menu = [...o.menu.filter((x) => x.id !== d.id), d]; title = `New: ${d.name}, ₹${d.price}`;
    } else { kind = 'news'; if (!title) throw new UserError('Write a headline.'); }
    const p = { id: randomUUID().slice(0, 8), at: this.now(), kind, title, text, code, tags: tagsIn(`${title} ${text}`) };
    c.posts.unshift(p); c.posts.length = Math.min(c.posts.length, 30); this.save(); this.db?.event(null, null, 'channel-post', { channel: id, ...p });
    const reached = [...this.rooms.map.values()].filter((r) => r.announce(c, p)).length;
    return { post: p, reached };
  }
  follow(id, who, on) { const c = this.get(id); who = clean(who, 40); if (!who) throw new UserError('Try that again.'); if (on) c.followers.add(who); else c.followers.delete(who); this.save(); this.db?.event(null, who, on ? 'channel-follow' : 'channel-unfollow', { channel: id }); return this.view(c, who); }

  /** Which of these people would care: the place can feed them, and serves what they crave. */
  fans(c, p, members) {
    const o = this.provider.outlet(c.id), tags = new Set(p?.tags ?? []);
    return members.filter(({ needs: n }) => {
      if (!n.cravings.length) return false;
      if (!o.menu) return (n.diet !== 'jain' || o.jain) && o.tags.some((t) => n.cravings.includes(t) && (!tags.size || tags.has(t)));
      return o.menu.some((d) => dishFits(d, n) && d.tags.some((t) => n.cravings.includes(t) && (!tags.size || tags.has(t))));
    });
  }
  news(members) {
    return [...this.map.values()].filter((c) => c.posts.length).map((c) => ({ channel: c.id, name: c.name, art: c.art, ...c.posts[0], for: this.fans(c, c.posts[0], members).map((m) => m.name) }))
      .sort((a, b) => b.for.length - a.for.length || b.at - a.at).slice(0, 12);
  }
}
