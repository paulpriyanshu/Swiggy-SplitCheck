// Live rush for the home page, from the same provider the rooms use.
import { channels, provider } from '@/src/hub';
import { guard } from '@/src/limits';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const slow = guard(req, 'read'); if (slow) return slow;
  await channels(); // brings in the restaurants people added
  const [food, tables, loads] = await Promise.all([provider.search_restaurants(), provider.search_restaurants_dineout(), provider.get_outlet_load()]);
  const menus = await Promise.all(food.map((r) => provider.get_restaurant_menu(r.id)));
  const coupons = await Promise.all(food.map((r) => provider.fetch_food_coupons(r.id)));
  const slots = await Promise.all(tables.map((r) => provider.get_available_slots(r.id, 4)));
  const order = food.map((restaurant, i) => ({
    kind: 'order', id: restaurant.id, restaurant: { ...restaurant, eta: restaurant.eta + loads[restaurant.id].extra }, load: loads[restaurant.id],
    from: Math.min(...menus[i].filter((d) => !d.tags.includes('dessert')).map((d) => d.price)), deal: coupons[i][0],
  }));
  const dineout = tables.flatMap((restaurant, i) => {
    if (!slots[i].length) return [];
    const best = slots[i].reduce((a, b) => (b.extra < a.extra ? b : a));
    return [{ kind: 'dineout', id: restaurant.id, restaurant, slots: slots[i], load: { extra: best.extra, level: best.level, best: best.id } }];
  });
  return Response.json({ order, dineout, phoneUrl: null });
}
