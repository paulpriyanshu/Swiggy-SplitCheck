// Temporary memory, kept only in this browser (localStorage). Each group you join gets one entry:
// the chat as you saw it, your picks and what you did. Every message is kept
// until you clear it, or until a group hasn't been used for 30 days (change LIFE for a different time).
// Cookies aren't used: they hold 4 KB and would be sent to the server with every request.
const PRE = 'splitcheck:room:', LIFE = 30 * 24 * 3600e3;
const keyOf = (e) => PRE + e.code + ':' + e.token;
// A UPI ID typed into the chat isn't written to disk.
const hide = (t) => String(t ?? '').replace(/(^|\s)[\w.-]{2,64}@(?:ok\w+|upi|ybl|ibl|axl|paytm|apl|[a-z]*(?:bank|hdfc|icici|sbi|axis)[a-z]*)(?=[\s.,]|$)/gi, '$1[UPI ID]');

export const memory = {
  all() {
    const out = [];
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith(PRE)) {
        let e = null; try { e = JSON.parse(localStorage.getItem(k)); } catch { /* damaged */ }
        if (!e?.code || !e.token || Date.now() - e.at > LIFE) localStorage.removeItem(k); else out.push(e);
      }
    } catch { /* storage is blocked: nothing is remembered */ }
    return out.sort((a, b) => b.at - a.at);
  },
  find(code, token) { return memory.all().find((e) => e.code === code && e.token === token) ?? null; },
  save(e) {
    const slim = e.messages.map(({ fresh, streaming, raise, deal, proposal, plan, ...m }) => ({ ...m, text: hide(m.text), mine: m.mine || (m.kind === 'chat' && m.from === e.me) }));
    const entry = { ...e, messages: slim, activity: e.activity.map((a) => ({ ...a, text: hide(a.text) })), at: Date.now() };
    const put = () => localStorage.setItem(keyOf(e), JSON.stringify(entry));
    // Browsers allow about 5 MB. If that ever fills up, the groups unused for longest make room first, then this one's oldest messages.
    for (;;) {
      try { put(); return; } catch {
        const oldest = memory.all().filter((x) => keyOf(x) !== keyOf(e)).at(-1);
        if (oldest) memory.drop(oldest); else if (entry.messages.length > 20) entry.messages = entry.messages.slice(entry.messages.length >> 1); else return; // storage is blocked
      }
    }
  },
  drop(e) { try { localStorage.removeItem(keyOf(e)); } catch { /* blocked */ } },
  clear() { memory.all().forEach(memory.drop); },
};

const NAMES = { veg: 'veg', nonveg: 'non-veg', jain: 'Jain', order: 'ordering in', out: 'going out', either: 'either ordering in or going out' };
/** What this person did between two views of the room, in words. */
export function whatIDid(was, now) {
  if (!was || !now || was.code !== now.code || was.me.id !== now.me.id) return [];
  const out = [], a = was.me.needs, b = now.me.needs, me = now.me.id, same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  if (a.budget !== b.budget && b.budget) out.push(`Set your budget to ₹${b.budget}`);
  if (a.diet !== b.diet && b.diet) out.push(`Chose ${NAMES[b.diet]}`);
  if (!same([a.cravings, a.foods], [b.cravings, b.foods])) out.push(b.cravings.length ? `Asked for ${(b.foods.length ? b.foods.map((f) => f.word) : b.cravings).join(', ')}` : 'Cleared your cravings');
  if (!same(a.wishes, b.wishes) || !same(a.avoid, b.avoid) || a.protein !== b.protein) out.push('Updated your preferences');
  if (a.mode !== b.mode) out.push(`Prefer ${NAMES[b.mode]}`);
  const voted = now.proposal?.votes[me], place = now.proposal?.options.find((o) => o.id === voted)?.restaurant.name;
  if (place && (was.proposal?.id !== now.proposal.id ? null : was.proposal.votes[me]) !== voted) out.push(`Voted for ${place}`);
  const p = now.plan, q = was.plan, inIt = p?.people.some((x) => x.id === me), name = p?.option.restaurant.name;
  if (inIt) {
    if (q?.id !== p.id) out.push(`The group chose ${name}`); else if (q.option.id !== p.option.id) out.push(`Switched to ${name}`);
    if (p.payer && !q?.payer) { const s = p.split?.find((x) => x.id === me); out.push(p.payer.id === me ? `Offered to pay for ${name}` : `You owe ${p.payer.name} ₹${s?.amount}`); }
    if (p.paid[me] && !q?.paid[me]) out.push(`Paid ${p.payer.name} back`);
    if (p.ref && !q?.ref) out.push(p.slot ? `Table booked at ${name}, ${p.slot.time}` : `Order placed with ${name}, ₹${p.option.bill.total}`);
    if (p.track?.stage === 4 && q?.track?.stage !== 4) out.push(`${name} order delivered`);
  }
  return out;
}
