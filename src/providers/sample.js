// Sample catalogue. Restaurant names, prices, coupons and slots are invented.
// Each method is named after the Swiggy MCP tool it stands in for, so a live
// provider can replace this file without touching the engine (see README).

// dish: [name, price, type, proteinGrams, cravingTags]
// type: 'j' = veg and Jain-friendly, 'v' = veg, 'n' = non-veg
const SPICY = /biryani|chilli|pepper|ghee roast|tandoori|tikka|seekh|shawarma|keema|podi|kathi/i;
const d = (name, price, type, protein, ...tags) => ({
  id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, price, protein,
  tags: [...tags, ...['chicken', 'mutton', 'paneer'].filter((x) => name.toLowerCase().includes(x))],
  veg: type !== 'n', jain: type === 'j', spicy: SPICY.test(name),
});

const FOOD = [
  { id: 'f1', name: 'Dum Pukht Junction', cuisines: ['Biryani', 'Mughlai'], art: 'biryani', rating: 4.4, eta: 32,
    coupons: [{ code: 'DUM100', pct: 50, cap: 100, min: 299 }, { code: 'GROUP20', pct: 20, cap: 250, min: 799 }],
    menu: [d('Chicken Dum Biryani', 289, 'n', 34, 'biryani'), d('Mutton Biryani', 379, 'n', 36, 'biryani'), d('Paneer Tikka Biryani', 259, 'v', 26, 'biryani'),
      d('Veg Dum Biryani', 209, 'v', 11, 'biryani'), d('Jain Veg Pulao', 189, 'j', 9, 'biryani'), d('Chicken Seekh Roll', 169, 'n', 25, 'rolls'), d('Jain Paneer Pulao', 239, 'j', 25, 'biryani'), d('Phirni', 79, 'j', 4, 'dessert')] },
  { id: 'f2', name: 'Firewood Pizza Yard', cuisines: ['Pizza', 'Italian'], art: 'pizza', rating: 4.3, eta: 28,
    coupons: [{ code: 'SLICE60', pct: 60, cap: 120, min: 249 }, { code: 'PARTY25', pct: 25, cap: 300, min: 999 }],
    menu: [d('Margherita Pizza', 219, 'v', 14, 'pizza'), d('Jain Margherita (no onion, no garlic)', 229, 'j', 14, 'pizza'), d('Farmhouse Pizza', 279, 'v', 16, 'pizza'),
      d('Pepper Chicken Pizza', 319, 'n', 29, 'pizza'), d('Paneer Protein Pizza', 309, 'v', 28, 'pizza'), d('Jain Paneer Pizza', 319, 'j', 26, 'pizza'), d('Pesto Salad Bowl', 189, 'v', 12, 'healthy'), d('Choco Lava Cake', 99, 'j', 4, 'dessert')] },
  { id: 'f3', name: 'Stacked Burger Works', cuisines: ['Burgers', 'American'], art: 'burger', rating: 4.2, eta: 24,
    coupons: [{ code: 'STACK75', pct: 50, cap: 75, min: 199 }, { code: 'CREW15', pct: 15, cap: 200, min: 699 }],
    menu: [d('Crispy Chicken Burger', 179, 'n', 26, 'burger'), d('Double Smash Chicken Burger', 249, 'n', 41, 'burger'), d('Aloo Crunch Burger', 99, 'v', 8, 'burger'),
      d('Paneer Crunch Burger', 169, 'v', 19, 'burger'), d('Jain Paneer Burger', 179, 'j', 18, 'burger'), d('Double Paneer Protein Burger', 239, 'v', 31, 'burger'), d('Jain Double Paneer Burger', 249, 'j', 30, 'burger'), d('Chicken Shawarma Wrap', 159, 'n', 27, 'rolls')] },
  { id: 'f4', name: 'Wok & Steam Co.', cuisines: ['Chinese', 'Momos'], art: 'noodles', rating: 4.1, eta: 35,
    coupons: [{ code: 'WOK80', pct: 40, cap: 80, min: 249 }, { code: 'TABLE20', pct: 20, cap: 220, min: 899 }],
    menu: [d('Chicken Hakka Noodles', 199, 'n', 25, 'chinese'), d('Veg Hakka Noodles', 159, 'v', 9, 'chinese'), d('Jain Hakka Noodles', 169, 'j', 9, 'chinese'),
      d('Chilli Chicken with Rice', 249, 'n', 33, 'chinese'), d('Chilli Paneer with Rice', 229, 'v', 25, 'chinese'), d('Steamed Chicken Momos', 139, 'n', 18, 'chinese'), d('Veg Momos', 109, 'v', 7, 'chinese'), d('Jain Tofu Rice Bowl', 229, 'j', 27, 'chinese', 'healthy')] },
  { id: 'f5', name: 'Ghee Roast Canteen', cuisines: ['South Indian'], art: 'dosa', rating: 4.5, eta: 22,
    coupons: [{ code: 'TIFFIN50', pct: 30, cap: 50, min: 149 }, { code: 'IDLI15', pct: 15, cap: 150, min: 599 }],
    menu: [d('Masala Dosa', 109, 'v', 8, 'south'), d('Jain Plain Dosa', 89, 'j', 7, 'south'), d('Ghee Podi Idli', 89, 'j', 8, 'south'), d('Paneer Protein Dosa', 179, 'v', 26, 'south'),
      d('Jain Pesarattu with Paneer', 189, 'j', 27, 'south', 'healthy'), d('Chicken Ghee Roast with Neer Dosa', 269, 'n', 34, 'south'), d('Curd Rice', 99, 'j', 8, 'south'), d('Kesari Bath', 59, 'j', 3, 'dessert')] },
  { id: 'f6', name: 'Tandoor Gully', cuisines: ['North Indian', 'Kebabs'], art: 'thali', rating: 4.3, eta: 38,
    coupons: [{ code: 'GULLY120', pct: 50, cap: 120, min: 349 }, { code: 'DAWAT20', pct: 20, cap: 350, min: 1199 }],
    menu: [d('Butter Chicken with Naan', 319, 'n', 38, 'north'), d('Dal Makhani Rice Bowl', 189, 'v', 17, 'north'), d('Paneer Butter Masala with Roti', 239, 'v', 26, 'north'), d('Jain Paneer Thali', 249, 'j', 27, 'north'),
      d('Jain Dal Thali', 179, 'j', 16, 'north'), d('Tandoori Chicken Half', 279, 'n', 48, 'north', 'healthy'), d('Rajma Chawal', 149, 'v', 15, 'north'), d('Gulab Jamun', 69, 'j', 4, 'dessert')] },
  { id: 'f7', name: 'Macro Kitchen', cuisines: ['Healthy', 'Bowls'], art: 'bowl', rating: 4.4, eta: 26,
    coupons: [{ code: 'LEAN90', pct: 40, cap: 90, min: 249 }, { code: 'SQUAD20', pct: 20, cap: 260, min: 899 }],
    menu: [d('Grilled Chicken Power Bowl', 269, 'n', 42, 'healthy'), d('Paneer Quinoa Bowl', 249, 'v', 28, 'healthy'), d('Jain Paneer Millet Bowl', 249, 'j', 27, 'healthy'), d('Jain Sprout Salad', 159, 'j', 14, 'healthy'),
      d('Soya Keema Wrap', 179, 'v', 29, 'rolls', 'healthy'), d('Chicken Protein Wrap', 199, 'n', 33, 'rolls', 'healthy'), d('Jain Paneer Biryani Bowl', 239, 'j', 25, 'biryani'), d('Yoghurt Berry Pot', 129, 'j', 9, 'dessert')] },
  { id: 'f8', name: 'Night Canteen', cuisines: ['Multi-cuisine', 'Fast food'], art: 'burger', rating: 4.0, eta: 30,
    coupons: [{ code: 'NIGHT100', pct: 40, cap: 100, min: 299 }, { code: 'HOSTEL20', pct: 20, cap: 240, min: 799 }],
    menu: [d('Chicken Biryani Box', 219, 'n', 28, 'biryani'), d('Veg Biryani Box', 159, 'v', 10, 'biryani'), d('Cheese Pizza 8 inch', 179, 'v', 13, 'pizza'), d('Chicken Keema Pizza', 239, 'n', 27, 'pizza'), d('Veg Cheese Burger', 119, 'v', 10, 'burger'),
      d('Chicken Burger', 149, 'n', 25, 'burger'), d('Veg Noodles', 129, 'v', 8, 'chinese'), d('Chicken Noodles', 169, 'n', 25, 'chinese'), d('Paneer Kathi Roll', 139, 'v', 18, 'rolls'), d('Jain Veg Pizza', 189, 'j', 12, 'pizza'),
      d('Jain Cheese Burger', 129, 'j', 11, 'burger'), d('Paneer Protein Rice', 209, 'v', 27, 'north'), d('Jain Paneer Rice', 209, 'j', 26, 'north'), d('Brownie', 79, 'v', 4, 'dessert')] },
  { id: 'f9', name: 'Kathi Corner', cuisines: ['Rolls', 'Street food'], art: 'roll', rating: 4.2, eta: 20,
    coupons: [{ code: 'ROLL60', pct: 50, cap: 60, min: 179 }, { code: 'ADDA15', pct: 15, cap: 180, min: 599 }],
    menu: [d('Egg Chicken Roll', 139, 'n', 26, 'rolls'), d('Double Chicken Roll', 189, 'n', 38, 'rolls'), d('Paneer Tikka Roll', 129, 'v', 17, 'rolls'), d('Soya Chaap Roll', 139, 'v', 26, 'rolls'), d('Jain Paneer Roll', 139, 'j', 17, 'rolls'),
      d('Jain Double Paneer Roll', 189, 'j', 28, 'rolls'), d('Mutton Roll', 199, 'n', 27, 'rolls'), d('Veg Chowmein Roll', 89, 'v', 7, 'rolls', 'chinese')] },
];

const DINEOUT = [
  { id: 'd1', name: 'Courtyard Biryani House', cuisines: ['Biryani', 'Mughlai'], tags: ['biryani', 'north', 'chicken', 'paneer', 'mutton'], art: 'biryani', rating: 4.4, km: 1.8, costForTwo: 900, offPct: 25, jain: true, pureVeg: false, spicy: true, protein: true },
  { id: 'd2', name: 'Oven & Olive', cuisines: ['Pizza', 'Italian'], tags: ['pizza', 'dessert', 'chicken', 'paneer'], art: 'pizza', rating: 4.5, km: 2.4, costForTwo: 1400, offPct: 30, jain: true, pureVeg: false, spicy: false, protein: true },
  { id: 'd3', name: 'Satvik Table', cuisines: ['North Indian', 'Jain'], tags: ['north', 'dessert', 'healthy', 'paneer'], art: 'thali', rating: 4.3, km: 1.1, costForTwo: 700, offPct: 20, jain: true, pureVeg: true, protein: true },
  { id: 'd4', name: 'Filter & Dosa', cuisines: ['South Indian'], tags: ['south', 'paneer'], art: 'dosa', rating: 4.6, km: 0.7, costForTwo: 400, offPct: 10, jain: true, pureVeg: true, protein: false },
  { id: 'd5', name: 'Lantern Street', cuisines: ['Chinese', 'Pan-Asian'], tags: ['chinese', 'chicken', 'paneer'], art: 'noodles', rating: 4.2, km: 3.0, costForTwo: 1200, offPct: 35, jain: false, pureVeg: false, spicy: true, protein: true },
  { id: 'd6', name: 'The Patty Room', cuisines: ['Burgers', 'Shakes'], tags: ['burger', 'dessert', 'rolls', 'chicken', 'paneer'], art: 'burger', rating: 4.1, km: 1.5, costForTwo: 800, offPct: 20, jain: true, pureVeg: false, spicy: false, protein: true },
  { id: 'd7', name: 'Rooftop Grill 21', cuisines: ['Kebabs', 'Continental'], tags: ['north', 'pizza', 'healthy', 'rolls', 'chicken', 'paneer'], art: 'bowl', rating: 4.4, km: 4.2, costForTwo: 2000, offPct: 40, jain: true, pureVeg: false, spicy: true, protein: true },
  { id: 'd8', name: 'Everybody Eats', cuisines: ['Multi-cuisine'], tags: ['biryani', 'pizza', 'burger', 'chinese', 'north', 'rolls', 'chicken', 'paneer'], art: 'noodles', rating: 4.0, km: 2.0, costForTwo: 600, offPct: 15, jain: true, pureVeg: false, spicy: true, protein: true },
];

const FEES = { delivery: 39, platform: 14, packaging: 20, gstPct: 5 };

// ---- Crowd model (simulated) ----
// Rush follows meal times, differs by outlet and drifts through the day. Orders
// placed from any room on this server join the same queue, so one group's order
// really does slow that outlet down for the next group.
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
const bump = (m, at, width) => Math.exp(-(((m - at) / width) ** 2));
const mealRush = (m) => Math.max(bump(m, 13 * 60 + 15, 55), bump(m, 20 * 60 + 30, 80));
const drift = (id, m) => { const b = m / 25, i = Math.floor(b), f = b - i; return hash(id + i) * (1 - f) + hash(id + (i + 1)) * f; };
export const level = (extra) => (extra >= 25 ? 'rush' : extra >= 10 ? 'busy' : 'calm');

/** `loads` fixes the extra minutes per outlet, for tests: { f5: 40 }. Anything not listed is calm. */
export function makeSampleProvider({ now = () => new Date(), loads = null, demoRush = false } = {}) {
  const placed = [], food = FOOD.map((r) => ({ ...r })), tables = DINEOUT;
  const clock = () => { const d = new Date(now().getTime() + 5.5 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  const stoves = (id) => 4 + Math.floor(hash('stoves' + id) * 4);
  function queueAt(id, m) {
    if (loads) return stoves(id) + Math.round(((loads[id] ?? 0) * stoves(id)) / 12);
    return Math.round(stoves(id) * (1 + mealRush(m) * 0.8) * (0.2 + drift(id, m) ** 2 * 3.4));
  }
  return {
    label: 'sample data',
    fees: FEES,
    async search_restaurants() { return food.map(({ menu, coupons, ...r }) => r); },
    async get_restaurant_menu(id) { return food.find((r) => r.id === id).menu; },
    async fetch_food_coupons(id) { return food.find((r) => r.id === id).coupons; },
    outlet: (id) => food.find((r) => r.id === id) ?? tables.find((r) => r.id === id),
    addOutlet(r) { const i = food.findIndex((x) => x.id === r.id); if (i < 0) food.push(r); else food[i] = r; },
    makeDish: (name, price, type, tags) => d(name, price, type, 0, ...tags.filter((t) => !['chicken', 'mutton', 'paneer'].includes(t))),
    /** The restaurant a message names, if any. The first two words are enough: "Ghee Roast". */
    findPlace(text) {
      const flat = (s) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `, t = flat(text);
      const hit = (n) => t.includes(flat(n)), short = (n) => flat(n).trim().split(' ').slice(0, 2).join(' ');
      const all = [...food, ...tables];
      return all.find((r) => hit(r.name)) ?? all.find((r) => short(r.name).length >= 8 && flat(r.name).trim().split(' ').length > 2 && hit(short(r.name))) ?? null;
    },
    /** For demos (npm run demo): the outlet a group picks gets a sudden rush, so the Dispatcher always has work. */
    demoSurge: demoRush ? (id) => placed.push({ id, size: stoves(id) * 3, until: now().getTime() + 30 * 60e3 }) : null,
    /** Not a Swiggy MCP tool: live data would come from Swiggy's own ETA or the outlet. */
    async get_outlet_load() {
      const t = now().getTime(), m = clock();
      for (let i = placed.length; i--;) if (placed[i].until < t) placed.splice(i, 1);
      return Object.fromEntries(food.map(({ id }) => {
        const queue = queueAt(id, m) + placed.filter((p) => p.id === id).reduce((a, p) => a + p.size, 0);
        const extra = Math.min(75, Math.round((Math.max(0, queue - stoves(id)) * 12) / stoves(id)));
        return [id, { queue, extra, level: level(extra) }];
      }));
    },
    async search_restaurants_dineout() { return tables; },
    async get_available_slots(id, guests) {
      // Half-hour slots, 12:00 to 22:30 IST, starting at least 45 minutes out.
      const nowMin = clock();
      const seed = Number(id.slice(1));
      const find = (from) => {
        const out = [];
        for (let m = 12 * 60; m <= 22 * 60 + 30; m += 30) {
          const seats = 2 + ((seed * 7 + (m / 30) * 5) % 9) * 2;
          const mealtime = m <= 15 * 60 || m >= 18 * 60 + 30;
          if (m >= from && mealtime && seats >= guests) out.push(m);
        }
        return out;
      };
      let day = 'Today';
      let mins = find(nowMin + 45);
      if (!mins.length) { day = 'Tomorrow'; mins = find(18 * 60 + 30); }
      // Each place has a few table sizes; a group gets the smallest that fits. The booking fee is per seat, so empty seats cost too.
      const table = [[2, 6], [4, 8], [2, 4, 6], [6, 10]][seed % 4].find((s) => s >= guests) ?? guests, seatFee = 50 + (seed % 4) * 25;
      return mins.slice(0, 5).map((m) => {
        const h = Math.floor(m / 60);
        const full = loads ? ((loads[id] ?? 0) >= 25 ? 0.95 : 0.3) : Math.min(1, 0.15 + mealRush(m) * (0.35 + hash(day + id + m) * 0.6));
        const extra = full >= 0.8 ? 25 : full >= 0.55 ? 10 : 0;
        return { id: `${day}-${m}`, day, table, fee: table * seatFee, full: Math.round(full * 100), extra, level: level(extra), time: `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` };
      });
    },
    async place_food_order(id, people = 1, eta = 30) { placed.push({ id, size: Math.ceil(people / 2), until: now().getTime() + eta * 60e3 }); return { ref: ref('SC') }; },
    async book_table() { return { ref: ref('TB') }; },
  };
}
const ref = (p) => p + Math.floor(100000 + Math.random() * 900000);
