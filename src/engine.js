// Finds restaurants that satisfy every person at once, and works out who owes what.
// All money is in whole rupees by the time it reaches a person.

const PROTEIN_MIN = 25; // grams per dish for "high protein"

export function dishFits(dish, n) {
  if (n.diet === 'veg' && !dish.veg) return false;
  if (n.diet === 'jain' && !dish.jain) return false;
  if (n.protein && dish.protein < PROTEIN_MIN) return false;
  if (dish.tags.some((t) => n.avoid.includes(t))) return false;
  return true;
}
const craves = (tags, n) => n.cravings.length > 0 && tags.some((t) => n.cravings.includes(t));

function dishScore(dish, n) {
  let s = 100 * dish.tags.filter((t) => n.cravings.includes(t)).length;
  if (dish.spicy && n.wishes?.includes('spicy')) s += 40;
  if (n.wishes?.includes('mild')) s += dish.spicy ? -60 : 15;
  if (n.wishes?.includes('cheap')) s -= dish.price / 8;
  if (n.wishes?.includes('fancy')) s += dish.price / 4;
  if (dish.tags.includes('dessert') && !n.cravings.includes('dessert')) s -= 60; // a sweet isn't dinner
  if (n.diet === 'nonveg' && !dish.veg) s += 15;
  return s + dish.price / 100;
}

/** Who asked for what, and whether this option delivers it. Used to rank, and as facts for the agents. */
const LABEL = { south: 'South Indian', north: 'North Indian', chinese: 'Chinese', quick: 'fast', top_rated: 'top rated', quiet: 'less crowd', mild: 'not spicy', fancy: 'premium' };
export function wishSheet(o, people) {
  const met = [], missed = [];
  for (const p of people) {
    const dish = o.lines?.find((l) => l.memberId === p.id)?.dish, r = o.restaurant, tags = dish ? dish.tags : r.tags;
    const put = (ok, w) => (ok ? met : missed).push(`${p.name} ${LABEL[w] ?? w}`);
    for (const c of p.needs.cravings) put(tags.includes(c), c);
    for (const w of p.needs.wishes ?? []) {
      if (w === 'spicy') put(dish ? dish.spicy : r.spicy, w);
      if (w === 'mild') put(dish ? !dish.spicy : true, w);
      if (w === 'fancy') put(dish ? dish.price >= 250 : r.costForTwo >= 1200, w);
      if (w === 'quick') put(dish ? r.eta <= 30 : r.km <= 1.5, w);
      if (w === 'quiet') put(o.load?.level === 'calm', w);
      if (w === 'top_rated') put(r.rating >= 4.4, w);
      if (w === 'cheap') put(dish ? o.lines.find((l) => l.memberId === p.id).share <= p.needs.budget * .7 : o.perHead <= p.needs.budget * .7, w);
    }
  }
  return { met, missed };
}

/** Split `total` whole rupees in proportion to `raw`, so the parts always add up exactly. */
export function allocate(total, raw) {
  const sum = raw.reduce((a, b) => a + b, 0);
  const exact = raw.map((r) => (sum ? (r / sum) * total : total / raw.length));
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  exact.map((e, i) => [e - Math.floor(e), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])
    .forEach(([, i]) => { if (left-- > 0) out[i]++; });
  return out;
}

export function bestCoupon(subtotal, coupons) {
  let best = null;
  for (const c of coupons) {
    if (subtotal < c.min) continue;
    const off = Math.min(c.cap, Math.floor((subtotal * c.pct) / 100));
    if (!best || off > best.off) best = { code: c.code, pct: c.pct, cap: c.cap, off };
  }
  return best;
}

/** Discount and GST follow what each person ordered; delivery and platform fees split equally. */
export function priceCart(prices, coupons, fees) {
  const subtotal = prices.reduce((a, b) => a + b, 0);
  const coupon = bestCoupon(subtotal, coupons);
  const net = subtotal - (coupon?.off ?? 0);
  const gst = Math.round((net * fees.gstPct) / 100);
  const fixed = fees.delivery + fees.platform + fees.packaging;
  const total = net + gst + fixed;
  const raw = prices.map((p) => (p / subtotal) * (net + gst) + fixed / prices.length);
  return { subtotal, coupon, gst, fixed, total, shares: allocate(total, raw) };
}

const within = (bill, people) => bill.shares.every((s, i) => s <= people[i].needs.budget);

/** Pick one dish each so that everyone's final share, fees included, is under their cap. */
export function fitCart(menu, coupons, fees, people) {
  const choices = people.map((p) =>
    menu.filter((x) => dishFits(x, p.needs)).sort((a, b) => dishScore(b, p.needs) - dishScore(a, p.needs)));
  if (choices.some((c) => !c.length)) return null;
  const pick = choices.map((c) => c[0]);
  for (;;) {
    const bill = priceCart(pick.map((x) => x.price), coupons, fees);
    if (within(bill, people)) return { pick, bill };
    const over = bill.shares.map((s, i) => [s - people[i].needs.budget, i]).filter(([o]) => o > 0).sort((a, b) => b[0] - a[0]);
    const i = over.map(([, k]) => k).find((k) => choices[k].some((x) => x.price < pick[k].price));
    if (i === undefined) break;
    pick[i] = choices[i].find((x) => x.price < pick[i].price);
  }
  const cheap = choices.map((c) => c.reduce((a, b) => (b.price < a.price ? b : a)));
  const bill = priceCart(cheap.map((x) => x.price), coupons, fees);
  return within(bill, people) ? { pick: cheap, bill } : null;
}

/** Dishes one person could switch to without pushing anybody over their cap. */
export function swapsFor(option, memberId, people) {
  const idx = option.lines.findIndex((l) => l.memberId === memberId);
  if (idx < 0) return [];
  const eaters = option.lines.map((l) => people.find((p) => p.id === l.memberId));
  if (eaters.some((p) => !p)) return [];
  return option.menu.filter((x) => dishFits(x, eaters[idx].needs)).filter((x) => {
    const prices = option.lines.map((l, i) => (i === idx ? x.price : l.dish.price));
    return within(priceCart(prices, option.coupons, option.fees), eaters);
  });
}

export function applySwap(option, memberId, dish) {
  option.lines.find((l) => l.memberId === memberId).dish = dish;
  reprice(option);
}
function reprice(o) {
  o.bill = priceCart(o.lines.map((l) => l.dish.price), o.coupons, o.fees);
  o.lines.forEach((l, i) => { l.share = o.bill.shares[i]; });
}

const perHead = (r) => Math.ceil((r.costForTwo / 2) * (1 - r.offPct / 100));
function tableFits(r, people) {
  return people.every(({ needs: n }) =>
    (n.diet !== 'jain' || r.jain) && (!n.protein || r.protein) && !(r.tags.length && r.tags.every((t) => n.avoid.includes(t))));
}

/** Put the live rush onto an option: `eta` is what to expect now, `usual` is a normal day. */
export function withLoad(o, loads) {
  if (o.kind === 'order') {
    const load = loads[o.id] ?? { queue: 0, extra: 0, level: 'calm' }, usual = o.restaurant.usual ?? o.restaurant.eta;
    o.restaurant = { ...o.restaurant, usual, eta: usual + load.extra }; o.load = load;
  } else {
    const best = o.slots.reduce((a, b) => (b.extra < a.extra ? b : a));
    o.load = { extra: best.extra, level: best.level, best: best.id };
  }
  return o;
}

async function loadFood(provider) {
  const rs = await provider.search_restaurants();
  return Promise.all(rs.map(async (r) => {
    const [menu, coupons] = await Promise.all([provider.get_restaurant_menu(r.id), provider.fetch_food_coupons(r.id)]);
    return { r, menu, coupons };
  }));
}

/** people: [{ id, name, needs: { budget, diet, protein, cravings, avoid, mode } }] */
export async function findOptions(provider, people, { exclude = new Set(), limit = 3, kind, only } = {}) {
  const [food, tables, loads] = await Promise.all([loadFood(provider), provider.search_restaurants_dineout(), provider.get_outlet_load()]);
  const craving = people.filter((p) => p.needs.cravings.length);

  const orders = food.filter(({ r }) => !exclude.has(r.id) && (!only || r.id === only)).flatMap(({ r, menu, coupons }) => {
    const cart = fitCart(menu, coupons, provider.fees, people);
    if (!cart) return [];
    const lines = people.map((p, i) => ({ memberId: p.id, dish: cart.pick[i], share: cart.bill.shares[i] }));
    const hits = people.filter((p, i) => craves(cart.pick[i].tags, p.needs)).length;
    return [{ kind: 'order', id: r.id, restaurant: r, menu, coupons, fees: provider.fees, lines, bill: cart.bill, hits,
      score: (r.rating ?? 4) * 2 - r.eta / 15 + (cart.bill.coupon?.off ?? 0) / cart.bill.subtotal * 5 }];
  });

  const budget = Math.min(...people.map((p) => p.needs.budget));
  let outs = tables.filter((r) => !exclude.has(r.id) && (!only || r.id === only) && perHead(r) <= budget && tableFits(r, people)).map((r) => {
    const hits = people.filter((p) => craves(r.tags, p.needs)).length;
    return { kind: 'dineout', id: r.id, restaurant: r, perHead: perHead(r), total: perHead(r) * people.length, hits,
      score: (r.rating ?? 4) * 2 - r.km / 2 + r.offPct / 10 };
  });
  outs = (await Promise.all(outs.map(async (o) => ({ ...o, slots: await provider.get_available_slots(o.id, people.length) })))).filter((o) => o.slots.length);

  for (const o of [...orders, ...outs]) {
    withLoad(o, loads);
    Object.assign(o, wishSheet(o, people));
    const want = (w) => people.filter((p) => p.needs.wishes?.includes(w)).length;
    o.score += o.met.length * 10 + want('top_rated') * (o.restaurant.rating ?? 4) * 2 - (o.kind === 'order' ? want('quick') * o.restaurant.eta / 4 : want('quick') * o.restaurant.km);
    o.calmScore = o.score;
    o.score -= o.load.extra / 5 + (o.load.level === 'rush' ? 4 : 0); // a long wait costs about as much as a missed wish
  }
  const rank = (a, b) => b.score - a.score;
  orders.sort(rank); outs.sort(rank);

  const modes = { order: 0, out: 0, either: 0 };
  people.forEach((p) => modes[p.needs.mode]++);
  let options;
  if (kind) options = (kind === 'order' ? orders : outs).slice(0, limit);
  else if (modes.out === 0 && modes.order > 0) options = orders.slice(0, limit);
  else if (modes.order === 0 && modes.out > 0) options = outs.slice(0, limit);
  else {
    const [a, b] = modes.out > modes.order ? [outs, orders] : [orders, outs];
    options = [a[0], b[0], a[1], b[1], ...a.slice(2), ...b.slice(2)].filter(Boolean).slice(0, limit);
  }
  // The place that would have made the list on a quiet day, so people know why it isn't there.
  const skipped = [...orders].sort((a, b) => b.calmScore - a.calmScore)[0];
  const moved = skipped && skipped.load.level === 'rush' && options.some((o) => o.kind === 'order') && !options.includes(skipped) ? { name: skipped.restaurant.name, eta: skipped.restaurant.eta } : null;
  return { options, modes, moved, craving: craving.length, checked: { food: food.length, dineout: tables.length } };
}

/** When nothing fits: the smallest set of budget raises that would unlock something. */
export async function explainMiss(provider, people) {
  const [food, tables] = await Promise.all([loadFood(provider), provider.search_restaurants_dineout()]);
  const asks = (mode) => people.some((p) => p.needs.mode === mode);
  const wantsOrder = asks('order') || !asks('out');
  const wantsOut = asks('out') || !asks('order');
  const plans = [];
  if (wantsOrder) for (const { r, menu, coupons } of food) {
    const cheap = people.map((p) => menu.filter((x) => dishFits(x, p.needs)).sort((a, b) => a.price - b.price)[0]);
    if (cheap.some((x) => !x)) continue;
    plans.push({ name: r.name, need: priceCart(cheap.map((x) => x.price), coupons, provider.fees).shares });
  }
  if (wantsOut) for (const r of tables) if (tableFits(r, people)) plans.push({ name: r.name, need: people.map(() => perHead(r)) });
  if (!plans.length) return { reason: 'diet' };
  const cost = (pl) => pl.need.reduce((a, n, i) => a + Math.max(0, n - people[i].needs.budget), 0);
  const best = plans.sort((a, b) => cost(a) - cost(b))[0];
  return { reason: 'budget', restaurant: best.name,
    raises: people.map((p, i) => ({ id: p.id, to: Math.ceil(best.need[i] / 10) * 10, over: best.need[i] > p.needs.budget })).filter((x) => x.over) };
}

/** A clearly faster place for the same people: same diets, same budgets, same kind of plan, most wishes kept. */
export async function findFaster(provider, people, current, { gain = 12 } = {}) {
  const { options } = await findOptions(provider, people, { exclude: new Set([current.id]), limit: 50, kind: current.kind });
  const time = (o) => (o.kind === 'order' ? o.restaurant.eta : o.load.extra);
  return options.filter((o) => time(o) <= time(current) - gain).sort((a, b) => b.met.length - a.met.length || b.score - a.score)[0] ?? null;
}
