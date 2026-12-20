'use client';
import { useMemo } from 'react';
import qrcode from 'qrcode-generator';
import Mascot from './Mascot';
import { CROWD } from '@/lib/constants';

export const Brand = () => (
  <span className="brand"><img src="/icon.svg" alt="" width="40" height="40" /><span>SplitCheck</span></span>
);
export const VegMark = ({ veg }) => (
  <svg className="mark" viewBox="0 0 16 16" role="img" aria-label={veg ? 'Veg' : 'Non-veg'}>
    <rect x="1" y="1" width="14" height="14" rx="3" fill="#fff" stroke={veg ? '#0f8a50' : '#a5371b'} strokeWidth="1.8" />
    {veg ? <circle cx="8" cy="8" r="3.6" fill="#0f8a50" /> : <path d="M8 4l4.2 7.4H3.8z" fill="#a5371b" />}
  </svg>
);
export const Rating = ({ value }) => (
  <span className="rating">
    <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#1ba672" /><path d="M10 4.6l1.6 3.4 3.7.4-2.8 2.5.8 3.7L10 12.8l-3.3 1.8.8-3.7-2.8-2.5 3.7-.4z" fill="#fff" /></svg>
    {value ? value.toFixed(1) : 'New'}
  </span>
);
export const Arrow = ({ back }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" style={back ? { transform: 'scaleX(-1)' } : undefined}><path d="M4 12h15M13 5.5l6.5 6.5-6.5 6.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const Percent = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="currentColor" /><g stroke="var(--deal)" fill="var(--deal)"><path d="M8 16l8-8" strokeWidth="2" strokeLinecap="round" /><circle cx="8.500" cy="8.500" r="1.300" /><circle cx="15.500" cy="15.500" r="1.300" /></g></svg>
);
export const Offer = ({ children, note }) => <p className="offer"><Percent /><span>{children}</span>{note && <small>{note}</small>}</p>;

export const Avatar = ({ person, tick }) => (
  <span className={'ava' + (person.persona ? ' funny' : '')} style={person.persona ? undefined : { background: person.color }} aria-hidden="true">
    {person.persona ? <Mascot persona={person.persona} size="100%" /> : [...person.name][0].toUpperCase()}
    {tick && <span className="tick"><svg viewBox="0 0 10 8"><path d="M1 4l3 3 5-6" fill="none" stroke="#fff" strokeWidth="2.2" /></svg></span>}
  </span>
);
export function QR({ text }) {
  const html = useMemo(() => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); }, [text]);
  return <div className="qr" dangerouslySetInnerHTML={{ __html: html }} />;
}

// Three bars fill up as the kitchen does; the words say the same thing.
export const Meter = () => <span className="meter" aria-hidden="true"><i /><i /><i /></span>;
export function Crowd({ option: o }) {
  const l = o.load;
  let text;
  if (o.kind === 'order') text = l.level === 'calm' ? 'Not busy, on usual time' : `${CROWD[l.level]}: ${l.queue} orders in the kitchen, about ${l.extra} mins extra`;
  else { const s = o.slots.find((x) => x.id === l.best); text = l.level === 'rush' ? `Packed at every time, food about ${l.extra} mins late` : `Least crowded at ${s.time}, ${s.full}% full`; }
  return <p className={'crowd ' + l.level}><Meter />{text}</p>;
}
