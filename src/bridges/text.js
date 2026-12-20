// Lets the same agents run in any chat app that only has plain text: Telegram now,
// WhatsApp or others later. People type; numbers are votes; everything else is said.
const rs = (n) => '₹' + n.toLocaleString('en-IN');
const LEVEL = { calm: 'not busy', busy: 'busy', rush: 'very busy' };
const NAMES = { listener: 'Listener', scout: 'Scout', matchmaker: 'Matchmaker', mediator: 'Mediator', dispatcher: 'Dispatcher', announcer: 'Announcer', host: 'Host' };

export function optionText(o, i, nameOf) {
  const r = o.restaurant, head = `${i + 1}. ${r.name}${r.rating ? ` (${r.rating})` : ''}`;
  if (o.kind === 'dineout') return `${head}\n   Table, ${r.km} km away, ${r.offPct}% off, about ${rs(o.perHead)} each`;
  return `${head}\n   ${r.eta} min, ${LEVEL[o.load.level]}. Total ${rs(o.bill.total)}${o.bill.coupon ? ` after ${rs(o.bill.coupon.off)} off` : ''}\n${o.lines.map((l) => `   ${nameOf(l.memberId)}: ${l.dish.name}, ${rs(l.share)}`).join('\n')}`;
}

/** Turns one room message into text for a chat app. Returns null for things the app shows by itself. */
export function toText(room, m) {
  if (m.kind !== 'bot') return null;
  const nameOf = (id) => room.members.get(id)?.name ?? 'Someone', out = [];
  const tag = m.mention && m.mention.id !== 'all' ? `@${m.mention.name} ` : '';
  out.push(`${tag}${m.text}`);
  if (m.proposal && room.proposal?.id === m.proposal) out.push(...room.proposal.options.map((o, i) => optionText(o, i, nameOf)), 'Reply with a number to vote.');
  if (m.plan && room.plan?.id === m.plan) {
    const p = room.plan, o = p.option;
    if (o.kind === 'dineout') out.push(`Free times: ${o.slots.map((s) => `${s.time} (${LEVEL[s.level]})`).join(', ')}\nReply like “book 8:30 pm”.`);
    else out.push('Whoever is paying: send your UPI ID, like name@okbank. Then say “place order”.');
  }
  if (m.agent === 'dispatcher' && room.plan?.alt && !room.plan.ref) out.push('Reply “switch” to vote for it.');
  if (m.deal) out.push(`${m.deal.text} Say “${m.deal.name}” to check it for the group.`);
  return { from: m.nick ?? NAMES[m.agent] ?? 'SplitCheck', text: out.join('\n\n') };
}

export const WELCOME = 'Hi, I’m SplitCheck. I find food that fits everyone here. Each of you, tell me your diet, budget and craving, like “veg, 300 tak, biryani khani hai”. I’ll do the rest.';
export const present = () => ({ readyState: 0, send() {} }); // counts as here, but text goes through the tap
