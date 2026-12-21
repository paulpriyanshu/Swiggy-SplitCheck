'use client';
import { useState } from 'react';
import { useRoom } from './RoomProvider';
import { Avatar, Crowd, Offer, QR, VegMark } from './Bits';
import { Photo } from './Home';
import Track from './Track';
import { rs } from '@/lib/constants';

const LEVEL = { calm: 'Quiet', busy: 'Busy', rush: 'Packed' };
const Row = ({ a, b, c }) => <div className={c}><span>{a}</span><span>{b}</span></div>;
const Bill = ({ b }) => (
  <div className="sum"><Row a="Items" b={rs(b.subtotal)} />{b.coupon && <Row a={`Coupon ${b.coupon.code}`} b={'−' + rs(b.coupon.off)} c="save" />}
    <Row a="Delivery, packaging, platform" b={rs(b.fixed)} /><Row a="GST" b={rs(b.gst)} /><Row a="Total" b={rs(b.total)} c="total" /></div>
);
const Facts = ({ o }) => {
  const r = o.restaurant, order = o.kind === 'order', c = o.bill?.coupon;
  return <>
    <div className="pair"><span>{r.cuisines.join(' • ')}</span><span>{order ? `${r.eta} mins` : `${rs(r.costForTwo)} for two`}</span></div>
    {!order && <div className="pair"><span>Table booking</span><span>{r.km.toFixed(1)} km</span></div>}
    {order ? c && <Offer note={c.code}>{rs(c.off)} off applied</Offer> : <Offer>Flat {r.offPct}% off the bill</Offer>}
  </>;
};
function usePerson() {
  const { S } = useRoom();
  return (id) => S.people.find((p) => p.id === id) ?? { name: S.plan?.people.find((p) => p.id === id)?.name ?? 'Someone', color: '#555' };
}

function Lines({ o, canSwap }) {
  const { S, send, swaps, closeSwaps } = useRoom(), person = usePerson();
  return (
    <ul className="lines">{[...o.lines].sort((a, b) => (b.memberId === S.me.id) - (a.memberId === S.me.id)).map((l) => {
      const self = l.memberId === S.me.id, open = canSwap && self && swaps?.option === o.id;
      return (
        <li key={l.memberId}><VegMark veg={l.dish.veg} /><div><span>{l.dish.name}</span><small>{self ? 'You' : person(l.memberId).name}</small>
          {canSwap && self && <button className="link" aria-expanded={!!open} onClick={() => (open ? closeSwaps() : send({ type: 'swaps', option: o.id }))}>{open ? 'Keep this' : 'Change dish'}</button>}</div><b>{rs(l.share)}</b>
          {open && <div className="swap">{swaps.dishes.length ? swaps.dishes.map((d) => <button key={d.id} onClick={() => { closeSwaps(); send({ type: 'swap', option: o.id, dish: d.id }); }}><VegMark veg={d.veg} /><span>{d.name}</span><span>{rs(d.price)}</span></button>)
            : <small>Nothing else here fits your picks and everyone’s budget.</small>}</div>}</li>
      );
    })}</ul>
  );
}

export function ProposalCards() {
  const { S, send } = useRoom(), person = usePerson(), P = S.proposal, can = P.eaters.includes(S.me.id);
  return <>
    <div className="opts">{P.options.map((o) => {
      const votes = Object.keys(P.votes).filter((id) => P.votes[id] === o.id), mine = P.votes[S.me.id] === o.id, all = o.met.length + o.missed.length;
      return (
        <article className={'place' + (mine ? ' mine' : '')} key={o.id}>
          <Photo o={o} badge={P.pick?.id === o.id ? `${P.pick.by}’s pick` : null} />
          <div className="body"><Facts o={o} /><Crowd option={o} />
            {all > 0 && <p className="fit" title={o.missed.length ? 'Missing: ' + o.missed.join(', ') : undefined}>{o.met.length} of {all} wishes matched</p>}
            {o.kind === 'order' ? <><Lines o={o} canSwap /><Bill b={o.bill} /></> : <>
              <div className="sum"><Row a="About each, after discount" b={rs(o.perHead)} /><Row a={`About, for ${P.eaters.length}`} b={rs(o.total)} c="total" /></div>
              <p className="sub">{o.slots[0].day}, free at</p><div className="slots">{o.slots.map((s) => <span key={s.id} className={'slot ' + s.level}>{s.time}<small>{LEVEL[s.level]}</small></span>)}</div></>}
            <div className="voters">{votes.length > 0 && <span className="stack">{votes.map((id) => <Avatar key={id} person={person(id)} />)}</span>}{votes.length ? `${votes.length} of ${P.needed} votes needed` : `Needs ${P.needed} vote${P.needed > 1 ? 's' : ''} to win`}</div>
            <button className={'btn full' + (mine ? '' : ' quiet')} aria-pressed={mine} disabled={!can} onClick={() => send({ type: 'vote', option: o.id })}>{mine ? 'Voted' : 'Vote for this'}</button>
          </div>
        </article>
      );
    })}</div>
    <button className="btn quiet more" onClick={() => send({ type: 'find', more: true })}>Something else</button>
  </>;
}

const Step = ({ title, children }) => <section className="step"><h4>{title}</h4>{children}</section>;
const seats = (n) => `${n} seat${n === 1 ? '' : 's'}`;

/** The booking fee is per seat. Share the empty ones with another group and everyone's share goes down. */
function ShareTable() {
  const { S, send } = useRoom(), p = S.plan, pool = S.pool, n = p.people.length;
  if (p.pooled) return <Step title="Shared table"><p className="sub">You’re at {pool?.hostGroup ?? 'another group'}’s table for {pool?.table ?? p.slot.table}{pool ? `, ${pool.seated} seated` : ''}. Booking {rs(pool?.each ?? p.slot.fee)} each.</p></Step>;
  const table = p.slot.table, total = p.slot.fee, seated = pool?.seated ?? n, each = pool?.each ?? Math.ceil(total / n), free = pool?.free ?? table - n, open = !!pool?.open;
  if (free < 1 && !pool?.guests.length) return null;
  return (
    <Step title={pool?.guests.length ? 'Shared table' : 'Share your table?'}>
      <p className="sub">Table for {table}, {seated} seated. Booking {rs(total)}, so <b>{rs(each)} each</b>.</p>
      {pool?.guests.length > 0 && <ul className="owed">{pool.guests.map((g) => <li key={g.group}><span>{g.group}</span><b>{g.count === 1 ? '1 person' : `${g.count} people`}</b></li>)}</ul>}
      {free > 0 && <p className="sub">{open ? `${seats(free)} open. Any group that fits can join, and each person who does brings everyone’s share down.` : `Let another group take the ${seats(free)}: when the table is full, it’s ${rs(Math.ceil(total / table))} each.`}</p>}
      {(free > 0 || open) && <div className="acts"><button className={open ? 'btn quiet' : 'btn'} onClick={() => send({ type: 'share', open: !open })}>{open ? 'Stop sharing' : `Share ${seats(free)}`}</button></div>}
    </Step>
  );
}

export function PlanCard() {
  const { S, send } = useRoom(), person = usePerson();
  const [upi, setUpi] = useState(''), [total, setTotal] = useState(''), [from, setFrom] = useState('');
  const p = S.plan, o = p.option, me = S.me.id, inPlan = p.people.some((x) => x.id === me), order = o.kind === 'order', mine = p.split?.find((s) => s.id === me);
  const link = mine && `upi://pay?pa=${encodeURIComponent(p.payer.upi)}&pn=${encodeURIComponent(p.payer.name)}&am=${mine.amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('SplitCheck ' + o.restaurant.name)}`;
  const pay = (e) => { e.preventDefault(); send({ type: 'pay', upi, total: total.replace(/[₹,\s]/g, '') }); };
  // Paying back: say which UPI ID it's from, and on a phone go straight to the UPI app with the amount filled in.
  const payBack = (e) => { e.preventDefault(); if (send({ type: 'paid', id: me, upi: from.trim() }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) location.href = link; };
  return (
    <article className="place plan"><Photo o={o} /><div className="body"><Facts o={o} />{!p.ref && <Crowd option={o} />}
      {p.alt && !p.ref && <Alternative plan={p} inPlan={inPlan} />}
      {order && <><Lines o={o} /><Bill b={o.bill} /></>}
      {!order && !p.ref && <Step title="Pick a time"><p className="sub">{o.slots[0].day}, {p.people.length} of you{o.slots[0].table ? `, at a table for ${o.slots[0].table}. Booking ₹${o.slots[0].fee}, ₹${Math.ceil(o.slots[0].fee / p.people.length)} each` : ''}</p><div className="slots">{o.slots.map((s) => <button key={s.id} className={'slot ' + s.level} disabled={!inPlan} onClick={() => send({ type: 'book', slot: s.id })}>{s.time}<small>{LEVEL[s.level]}</small></button>)}</div></Step>}
      {!order && p.ref && <p className="done">{p.slot.day} at {p.slot.time}, table for {p.people.length}. Demo booking {p.ref}.</p>}
      {!order && p.ref && p.slot.fee > 0 && inPlan && <ShareTable />}
      {(order || p.ref) && !p.payer && inPlan && (
        <Step title={order ? 'Who’s paying for the order?' : 'After the meal, who paid?'}><form className="payform" onSubmit={pay}>
          {!order && <label>Bill total in rupees<input value={total} onChange={(e) => setTotal(e.target.value)} inputMode="numeric" placeholder={String(o.total)} /></label>}
          <label>Your UPI ID, so friends can pay you back<input name="upi" value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="name@okbank" autoCapitalize="none" spellCheck={false} autoComplete="off" /></label>
          <button className="btn">{order ? 'I’ll pay, split it' : 'I paid, split it'}</button></form></Step>
      )}
      {p.split && p.payer.id === me && p.split.length > 1 && (
        <Step title="Coming back to you"><ul className="owed">{p.split.filter((s) => s.id !== me).map((s) => <li key={s.id}><Avatar person={person(s.id)} /><span>{s.name}{typeof p.paid[s.id] === 'string' && <small className="sub"> from {p.paid[s.id]}</small>}</span><b>{rs(s.amount)}</b><button className={p.paid[s.id] ? 'paid' : 'link'} onClick={() => send({ type: 'paid', id: s.id })}>{p.paid[s.id] ? 'Received' : 'Mark received'}</button></li>)}</ul></Step>
      )}
      {p.split && p.payer.id === me && order && !p.ref && <div className="acts"><button className="btn" onClick={() => send({ type: 'place', anyway: !!p.late })}>{p.late ? `Place anyway, ${o.restaurant.eta} mins` : `Place demo order, ${rs(o.bill.total)}`}</button></div>}
      {mine && p.payer.id !== me && (
        <Step title={`Pay ${p.payer.name}`}>{p.paid[me] ? <>
          <p className="paid">{rs(mine.amount)} paid{typeof p.paid[me] === 'string' ? ` from ${p.paid[me]}` : ''}</p>
          <div className="acts"><button className="btn quiet" onClick={() => send({ type: 'paid', id: me })}>Undo</button></div></> : <>
          <div className="due"><div><p className="amt">{rs(mine.amount)}</p><p className="sub">to {p.payer.upi}</p></div><QR text={link} /></div>
          <form className="payform" onSubmit={payBack}>
            <label>Your UPI ID, the one you’re paying from<input name="from" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="name@okbank" autoCapitalize="none" spellCheck={false} autoComplete="off" /></label>
            <div className="acts"><button className="btn">Pay {rs(mine.amount)}</button><a className="btn quiet" href={link}>Open UPI app</a></div>
          </form></>}</Step>
      )}
      {p.track && <Track track={p.track} name={o.restaurant.name} />}
      {order && p.ref && <p className="done">Demo order {p.ref} placed. A real one would arrive around {new Date(p.due).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.</p>}
      {p.ref && (!order || p.track?.stage === 4) && inPlan && <div className="acts"><button className="btn quiet" onClick={() => send({ type: 'fresh' })}>Plan the next meal</button></div>}
      {!p.ref && !Object.keys(p.paid).length && <p className="again"><button className="link" onClick={() => send({ type: 'reopen' })}>Reopen voting</button></p>}
    </div></article>
  );
}

function Alternative({ plan, inPlan }) {
  const { S, send } = useRoom(), { option: a, votes, needed } = plan.alt, now = plan.option, order = a.kind === 'order', mine = !!votes[S.me.id], share = a.lines?.find((l) => l.memberId === S.me.id);
  return (
    <section className="alt"><h4>{order ? 'Faster' : 'Calmer'}: {a.restaurant.name}</h4>
      <p>{order ? `${a.restaurant.eta} mins instead of ${now.restaurant.eta}, ${rs(a.bill.total)} in total` : `Rated ${a.restaurant.rating?.toFixed(1) ?? 'new'}, about ${rs(a.perHead)} each`}</p>
      {share && <p className="sub">You’d get {share.dish.name} for {rs(share.share)}</p>}<Crowd option={a} />
      <div className="acts"><button className={'btn' + (mine ? '' : ' quiet')} aria-pressed={mine} disabled={!inPlan} onClick={() => send({ type: 'switch' })}>{mine ? 'Voted to switch' : 'Vote to switch'}</button><span className="sub">{Object.keys(votes).length} of {needed} votes</span></div>
    </section>
  );
}
