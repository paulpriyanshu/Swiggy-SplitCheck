'use client';
import { useEffect, useRef, useState } from 'react';

const STAGES = ['Order accepted', 'Kitchen is cooking', 'Rider picked it up', 'Almost there', 'Delivered'];
const LEAVE = 0.5; // the rider sets off halfway through

/** Live order tracking. The server says how far along it is; this fills in the moments between. */
export default function Track({ track, name }) {
  const from = useRef({}), road = useRef(null), [f, setF] = useState(0), [at, setAt] = useState({ x: 28, y: 92 });
  useEffect(() => { from.current = { t: performance.now(), done: track.done }; }, [track.done]);
  useEffect(() => {
    const tick = () => {
      const n = track.stage === 4 ? 1 : Math.min(0.995, (from.current.done + performance.now() - from.current.t) / (track.ms || 1)); setF(n);
      const r = road.current; if (r) { const p = r.getPointAtLength(r.getTotalLength() * Math.max(0, (n - LEAVE) / (1 - LEAVE))); setAt({ x: p.x, y: p.y }); }
    };
    tick(); if (track.stage === 4) return; const t = setInterval(tick, 200); return () => clearInterval(t);
  }, [track]);
  const left = Math.ceil(track.eta * (1 - f));
  return (
    <section className="track"><div className="row"><h4>{STAGES[track.stage]}</h4><b>{track.stage === 4 ? 'Enjoy!' : `${left} min left`}</b></div>
      <svg className="map" viewBox="0 0 340 130" role="img" aria-label={`Map: ${STAGES[track.stage]}`}>
        <rect width="340" height="130" rx="16" fill="#e9efe6" /><g stroke="#fff" strokeWidth="13" fill="none"><path d="M0 92H340M78 0V130M190 0V130M276 0V130M0 34H340" /></g><g fill="#cfe3c6"><rect x="92" y="45" width="40" height="34" rx="7" /><rect x="206" y="105" width="56" height="25" rx="7" /></g><g fill="#dcdfe6"><rect x="10" y="46" width="52" height="32" rx="5" /><rect x="140" y="46" width="38" height="32" rx="5" /><rect x="205" y="46" width="58" height="32" rx="5" /><rect x="92" y="4" width="84" height="20" rx="5" /></g>
        <path ref={road} d="M28 92H78Q78 92 78 88V38Q78 34 82 34H186Q190 34 190 38V88Q190 92 194 92H272Q276 92 276 88V38Q276 34 280 34H312" stroke="#ff5200" strokeWidth="5" fill="none" strokeLinecap="round" strokeDasharray="1 9" />
        <g transform="translate(28 92)"><circle r="15" fill="#ff5200" /><path d="M-5-7v6q0 3 2.5 3V8M-5-7v4M-2.5-7v5M0-7v5q0 3-2.5 4M5-7q-4 5 0 9V8" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" /></g>
        <g transform="translate(312 34)"><circle r="15" fill="#02060c" /><path d="M-7 0L0-7 7 0M-5-1v7H5v-7" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>
        {f >= LEAVE && track.stage < 4 && <g transform={`translate(${at.x} ${at.y - 6})`}><circle cx="-8" cy="9" r="5" fill="#22252b" /><circle cx="9" cy="9" r="5" fill="#22252b" /><path d="M-8 9L-3 1H5L9 9M5 1l3-7h4" stroke="#1763a6" strokeWidth="3.5" fill="none" strokeLinecap="round" /><rect x="-15" y="-10" width="12" height="11" rx="2" fill="#ff5200" /><circle cx="1" cy="-11" r="4.5" fill="#02060c" /><path d="M1-7v7" stroke="#02060c" strokeWidth="4" /></g>}
      </svg>
      <ol>{STAGES.map((s, i) => <li key={s} className={i < track.stage || track.stage === 4 ? 'past' : i === track.stage ? 'now' : ''} aria-current={i === track.stage ? 'step' : undefined}>{s}</li>)}</ol>
      <p className="hint">Sped up for the demo. Nothing is really on its way from {name}.</p>
    </section>
  );
}
