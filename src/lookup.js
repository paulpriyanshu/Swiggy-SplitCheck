// What the bot may use to answer a question: the group as it is right now, plus the
// menus, deals and tables the question is about. Gemma words the answer; this finds the facts.
import { CRAVINGS, WISHES, normalise } from './parser.js';
import { withLoad } from './engine.js';

const has = (t, re) => new RegExp(`\\b(?:${re.source ?? re})\\b`).test(t);
const DIET = { veg: 'veg', nonveg: 'non-veg', jain: 'Jain' };
// Words that also turn up in dish names ("with") or are never a dish, so they don't count as asking for one.
const STOP = new Set('with from have that this what which where kahan kaha kuch wala wali wale bata batao bolo milega milegi milenge milta milti available chahiye khana khaana menu order sabse cheapest sasta best kaunsa konsa kisme kidhar protein zyada jyada spicy teekha healthy light halka'.split(' '));

/** Returns { lines: [{ text, names }], found, dishes }. `names` are what a price must be quoted with. */
export async function gather(room, text) {
  const t = normalise(text), provider = room.provider, lines = [], add = (line, ...names) => lines.push({ text: line, names: names.map((n) => n.toLowerCase()) });
  const people = [...room.members.values()], plan = room.plan;

  for (const m of people.slice(0, 10)) {
    const n = m.needs, food = n.foods.length ? n.foods.map((f) => f.word) : n.cravings.map((c) => CRAVINGS[c][0]);
    add(`${m.name}: ${[n.budget ? `budget ₹${n.budget}` : 'no budget yet', n.diet ? DIET[n.diet] : 'no diet yet', food.length && `wants ${food.join(' and ')}`, n.avoid.length && `avoids ${n.avoid.join(' and ')}`, ...n.wishes.map((w) => WISHES[w][0])].filter(Boolean).join(', ')}.`, m.name);
  }
  if (room.mood) add(`Group meter: ${{ easy: 'green, easy to please', tricky: 'yellow, getting tricky', clash: 'red, hard to please' }[room.mood.level]}. Total budget pool ₹${room.mood.pool}. ${room.mood.fits} of ${room.mood.total} places fit everyone.`, 'pool', 'total', 'budget', 'place', 'jagah', 'meter');
  if (plan) {
    const o = plan.option, r = o.restaurant;
    add(`The group chose ${r.name}${o.bill ? `, total bill ₹${o.bill.total}${o.bill.coupon ? `, ₹${o.bill.coupon.off} saved` : ''}` : `, about ₹${o.perHead} each`}.`, r.name, 'bill', 'total');
    o.lines?.forEach((l) => { const who = room.members.get(l.memberId)?.name; if (who) add(`${who} gets ${l.dish.name} and pays ₹${l.share}.`, who, l.dish.name); });
    add(plan.payer ? `${plan.payer.name} is paying. Already paid back: ${plan.people.filter((p) => plan.paid[p.id]).map((p) => p.name).join(', ') || 'nobody yet'}.` : 'Nobody has offered to pay yet.');
    if (plan.slot) add(`Table booked for ${plan.slot.time}.`, 'table', 'book', r.name);
  } else if (room.proposal) { const n = {}; Object.values(room.proposal.votes).forEach((v) => { n[v] = (n[v] ?? 0) + 1; }); const max = Math.max(0, ...Object.values(n)), top = room.proposal.options.filter((o) => max && n[o.id] === max);
   add(!max ? 'Nobody has voted yet, so no option is ahead.' : top.length > 1 ? `Votes are tied between ${top.map((o) => o.restaurant.name).join(' and ')}.` : `${top[0].restaurant.name} is ahead in the votes.`);
   room.proposal.options.forEach((o, i) => {
    const votes = Object.entries(room.proposal.votes).filter(([, v]) => v === o.id).map(([id]) => room.members.get(id)?.name).filter(Boolean);
    add(`Option ${i + 1} is ${o.restaurant.name}: ${o.bill ? `total ₹${o.bill.total}, ${o.restaurant.eta} min` : `table, about ₹${o.perHead} each`}. Votes: ${votes.join(', ') || 'none'}.`, o.restaurant.name, `option ${i + 1}`);
   }); }

  // The part of the catalogue the question is about.
  const place = provider.findPlace?.(text), tags = place ? [] : Object.keys(CRAVINGS).filter((k) => has(t, CRAVINGS[k][1]));
  const veg = has(t, 'jain') ? 'jain' : has(t, 'non ?-?veg|nonveg') ? 'nonveg' : has(t, 'veg|vegetarian') ? 'veg' : null;
  const [outlets, loads] = await Promise.all([provider.search_restaurants(), provider.get_outlet_load()]);
  let dishes = [];
  for (const r of outlets) {
    if (place && r.id !== place.id) continue;
    for (const d of await provider.get_restaurant_menu(r.id)) dishes.push({ ...d, at: r.name, atId: r.id });
  }
  if (veg) dishes = dishes.filter((d) => (veg === 'jain' ? d.jain : veg === 'veg' ? d.veg : !d.veg));
  if (has(t, WISHES.spicy[1]) && !has(t, WISHES.mild[1])) dishes = dishes.filter((d) => d.spicy);
  const protein = has(t, 'protein'), cheap = has(t, WISHES.cheap[1]) || has(t, 'kam (?:price|daam|paise)'), dear = has(t, 'mehe?nga|expensive|premium|costly'), cap = Number(t.match(/\b(?:under|below|within|max) (\d{2,5})\b|\b(\d{2,5}) (?:tak|ke andar|se kam)\b/)?.slice(1).find(Boolean) ?? 0);
  // A dish asked for by name ("momos", "paneer tikka") beats a whole cuisine.
  const words = t.split(' ').filter((w) => w.length >= 4 && !STOP.has(w)), named = place ? [] : dishes.filter((d) => words.some((w) => ` ${normalise(d.name)} `.includes(` ${w}`)));
  const asked = place || named.length || tags.length || veg || protein || cheap || dear || cap;
  if (named.length) dishes = named; else if (tags.length) dishes = dishes.filter((d) => tags.every((k) => d.tags.includes(k)));
  if (cap) dishes = dishes.filter((d) => d.price <= cap);
  dishes.sort((a, b) => (protein ? b.protein - a.protein : dear ? b.price - a.price : a.price - b.price));
  if (!tags.includes('dessert') && !place) dishes = dishes.filter((d) => !d.tags.includes('dessert'));
  dishes = asked && (!place || place.menu) ? dishes.slice(0, place ? 8 : 5) : [];
  // Asked for the cheapest, dearest or most protein? Then the answer is already known.
  const best = dishes.length && (protein || dear || cheap) ? dishes[0] : null;
  if (best) add(`Answer: the ${protein ? 'most protein' : dear ? 'most expensive' : 'cheapest'} is ${best.name} at ${best.at}, ₹${best.price}${best.protein ? `, ${best.protein} g protein` : ''}.`, best.name, best.at);
  if (dishes.length) lines.push({ text: `${place ? `Menu at ${place.name}` : 'Matching dishes'}, ${protein ? 'most protein' : dear ? 'most expensive' : 'cheapest'} first:`, names: [] });
  dishes.forEach((d) => add(`${d.name} at ${d.at}, ₹${d.price}, ${d.veg ? 'veg' : 'non-veg'}${d.protein ? `, ${d.protein} g protein` : ''}${d.spicy ? ', spicy' : ''}.`, d.name, d.at));
  if (place) {
    if (place.menu) { const r = withLoad({ kind: 'order', id: place.id, restaurant: place }, loads).restaurant; add(`${place.name}: ${place.rating ? `rated ${place.rating}, ` : ''}delivery in about ${r.eta} minutes now.`, place.name); for (const c of await provider.fetch_food_coupons(place.id)) add(`${place.name} offer ${c.code}: ${c.pct}% off up to ₹${c.cap}, on orders above ₹${c.min}.`, place.name, c.code); }
    else add(`${place.name}: table booking, ${place.cuisines.join(' and ')}, rated ${place.rating}, ₹${place.costForTwo} for two, ${place.offPct}% off, ${place.km} km away.`, place.name);
  } else if (has(t, 'offers?|deals?|discounts?|coupons?|sale')) (room.channels?.news(people) ?? []).slice(0, 4).forEach((n) => add(`${n.name} posted: ${n.title}.`, n.name));
  else if (has(t, 'tables?|dine|dineout|bahar|restaurants?')) (await provider.search_restaurants_dineout()).filter((r) => !tags.length || r.tags.some((x) => tags.includes(x))).sort((a, b) => b.rating - a.rating).slice(0, 4).forEach((r) => add(`${r.name}: table booking, ${r.cuisines.join(' and ')}, rated ${r.rating}, ₹${r.costForTwo} for two, ${r.offPct}% off.`, r.name));
  return { lines, dishes, place, best };
}
