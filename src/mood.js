// The group meter: how hard is it to feed these people from one place?
// Budgets and diets are hard limits, so the gap between them matters most.
import { findOptions } from './engine.js';

const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const OPEN = { budget: 10000, diet: 'nonveg' }; // not answered yet, so not a limit yet

export async function readMood(provider, members) {
  const said = members.filter((m) => m.needs.budget !== null || m.needs.diet !== null || m.needs.cravings.length);
  if (!said.length) return null;
  const people = said.map((m) => ({ id: m.id, name: m.name, needs: { ...m.needs, budget: m.needs.budget ?? OPEN.budget, diet: m.needs.diet ?? OPEN.diet } }));
  const modes = new Set(people.map((p) => p.needs.mode)), both = !(modes.has('order') ^ modes.has('out'));
  const look = (kind) => findOptions(provider, people, { kind, limit: 99 });
  const [food, out] = await Promise.all([both || modes.has('order') ? look('order') : null, both || modes.has('out') ? look('dineout') : null]);
  const fits = [...(food?.options ?? []), ...(out?.options ?? [])], total = (food ? food.checked.food : 0) + (out ? out.checked.dineout : 0);
  const best = fits.reduce((a, o) => (!a || o.met.length > a.met.length ? o : a), null), wishes = best ? best.met.length + best.missed.length : 0;

  const paying = said.filter((m) => m.needs.budget !== null).sort((a, b) => a.needs.budget - b.needs.budget);
  const low = paying[0], high = paying.at(-1), ratio = low ? high.needs.budget / low.needs.budget : 1;
  const reasons = [];
  let score = 0;
  const add = (n, text) => { score += n; reasons.push({ n, text }); };
  if (!fits.length) add(70, 'No single place fits everyone right now');
  else if (fits.length / total < 0.35) add(15, `Only ${fits.length} of ${total} places fit everyone`);
  if (ratio >= 1.6) add(ratio >= 4 ? 60 : ratio >= 2.5 ? 40 : 18, `${low.name} has ₹${low.needs.budget}, ${high.name} has ₹${high.needs.budget}`);
  const fancy = said.filter((m) => m.needs.wishes.includes('fancy')), cheap = said.filter((m) => m.needs.wishes.includes('cheap') || (m.needs.budget !== null && m.needs.budget <= 300 && !m.needs.wishes.includes('fancy')));
  if (fancy.length && cheap.length) add(25, `${list(fancy.map((m) => m.name))} want${fancy.length === 1 ? 's' : ''} premium food, ${list(cheap.map((m) => m.name))} want${cheap.length === 1 ? 's' : ''} to spend less`);
  if (best?.missed.length) add(Math.round((30 * best.missed.length) / wishes), `Best place still misses: ${list(best.missed.slice(0, 3))}`);
  if (modes.has('order') && modes.has('out')) add(12, 'Some want to order in, some want to go out');
  score = Math.min(100, score);
  const pool = paying.reduce((a, m) => a + m.needs.budget, 0);
  return { score, level: score >= 60 ? 'clash' : score >= 28 ? 'tricky' : 'easy', fits: fits.length, total, pool,
    spend: best && paying.length === said.length ? (best.kind === 'order' ? best.bill.total : best.total) : null, low: low?.name, high: high?.name,
    reasons: reasons.sort((a, b) => b.n - a.n).slice(0, 3).map((r) => r.text) };
}
