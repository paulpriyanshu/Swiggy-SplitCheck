import test from 'node:test';
import assert from 'node:assert/strict';
import { findOptions, explainMiss, allocate, priceCart, dishFits, swapsFor, applySwap } from '../src/engine.js';
import { makeSampleProvider } from '../src/providers/sample.js';

const provider = makeSampleProvider({ now: () => new Date('2026-12-20T12:00:00Z') });
const needs = (o) => ({ budget: 300, diet: 'veg', protein: false, cravings: [], avoid: [], wishes: [], mode: 'either', ...o });
const group = (...ns) => ns.map((n, i) => ({ id: `p${i}`, name: `P${i}`, needs: needs(n) }));

test('shares always add up to the total', () => {
  for (let t = 1; t < 400; t += 7) assert.equal(allocate(t, [1, 2.5, 3.3]).reduce((a, b) => a + b), t);
  const fees = { delivery: 39, platform: 14, packaging: 20, gstPct: 5 };
  const b = priceCart([289, 109, 99], [{ code: 'A', pct: 50, cap: 100, min: 200 }], fees);
  assert.equal(b.total, 497 - 100 + Math.round(397 * 0.05) + 73);
  assert.equal(b.shares.reduce((a, c) => a + c), b.total);
});

test('random groups: no option ever breaks a diet, an avoid or a budget', async () => {
  let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const tags = ['biryani', 'pizza', 'burger', 'chinese', 'south', 'north', 'rolls', 'healthy', 'dessert', 'chicken', 'paneer'];
  let found = 0, raised = 0;
  for (let k = 0; k < 400; k++) {
    const people = group(...Array.from({ length: 1 + rnd(6) }, () => ({ budget: 80 + rnd(500), diet: ['veg', 'nonveg', 'jain'][rnd(3)], protein: rnd(4) === 0,
      cravings: rnd(3) ? [tags[rnd(11)]] : [], wishes: rnd(3) ? [] : [['spicy', 'quick', 'top_rated', 'cheap'][rnd(4)]], avoid: rnd(5) ? [] : [tags[rnd(11)]], mode: ['order', 'out', 'either'][rnd(3)] })));
    const { options } = await findOptions(provider, people);
    for (const o of options) {
      found++;
      people.forEach((p, i) => {
        if (o.kind === 'order') {
          assert.equal(o.lines[i].memberId, p.id); assert.ok(dishFits(o.lines[i].dish, p.needs)); assert.ok(o.lines[i].share <= p.needs.budget);
        } else { assert.ok(o.perHead <= p.needs.budget); if (p.needs.diet === 'jain') assert.ok(o.restaurant.jain); }
      });
      if (o.kind === 'order') {
        assert.equal(o.lines.reduce((a, l) => a + l.share, 0), o.bill.total);
        for (const s of swapsFor(o, 'p0', people).slice(0, 3)) { applySwap(o, 'p0', s); o.lines.forEach((l, i) => assert.ok(l.share <= people[i].needs.budget)); }
      }
    }
    if (!options.length) {
      const why = await explainMiss(provider, people);
      if (why.reason === 'budget') { // the raise we quote must really work
        raised++;
        why.raises.forEach((r) => { people.find((p) => p.id === r.id).needs.budget = r.to; });
        assert.ok((await findOptions(provider, people)).options.length, JSON.stringify(people));
      }
    }
  }
  assert.ok(found > 200 && raised > 10);
});

test('everyone ordering in never shows a table, and the reverse', async () => {
  const a = await findOptions(provider, group({ mode: 'order' }, { mode: 'either' }));
  assert.ok(a.options.length && a.options.every((o) => o.kind === 'order'));
  const b = await findOptions(provider, group({ mode: 'out' }, { mode: 'out' }));
  assert.ok(b.options.length && b.options.every((o) => o.kind === 'dineout'));
  const c = await findOptions(provider, group({ mode: 'out' }, { mode: 'order' }));
  assert.equal(new Set(c.options.map((o) => o.kind)).size, 2);
});
