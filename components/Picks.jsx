'use client';
import { useEffect, useState } from 'react';
import { useRoom } from './RoomProvider';
import { VegMark } from './Bits';
import Dish from './Dish';
import { CRAVINGS, CRAVING_ART, DIETS, MODES, WISHES } from '@/lib/constants';

const toggle = (a, x) => (a.includes(x) ? a.filter((y) => y !== x) : [...a, x]);

export default function Picks({ onDone }) {
  const { S, send, say } = useRoom(), saved = S.me.needs;
  const [edit, setEdit] = useState(null); // unsaved changes win over what the chat fills in
  const d = edit ?? { ...saved, budget: saved.budget ?? 300 };
  const set = (patch) => setEdit({ ...d, ...patch });
  const key = JSON.stringify(saved);
  useEffect(() => { setEdit(null); }, [key]);

  const submit = (e) => {
    e.preventDefault();
    if (!d.diet) return say('Pick veg, non-veg or Jain first.');
    if (send({ type: 'needs', needs: { ...d, budget: Number(d.budget) } })) onDone();
  };
  const radio = (label, options, name) => (
    <fieldset><legend>{label}</legend><div className="chips" role="radiogroup" aria-label={label}>
      {Object.entries(options).map(([k, t]) => <button key={k} type="button" role="radio" className="chip" aria-checked={d[name] === k} onClick={() => set({ [name]: k })}>{name === 'diet' && <VegMark veg={k !== 'nonveg'} />}{t}</button>)}
      {name === 'diet' && <button type="button" className="chip" aria-pressed={d.protein} onClick={() => set({ protein: !d.protein })}>High protein</button>}
    </div></fieldset>
  );
  return (
    <form className="picks" onSubmit={submit} noValidate>
      <div className="row"><h2>Your picks</h2><button type="button" className="link only-small" onClick={onDone}>Close</button></div>
      {radio('What do you eat?', DIETS, 'diet')}
      <fieldset><legend>Most you’ll spend</legend>
        <div className="budget"><input type="range" min="100" max="1500" step="25" aria-label="Budget cap" value={Math.min(1500, Math.max(100, Number(d.budget) || 100))} onChange={(e) => set({ budget: e.target.value })} />
          <div className="rupee"><span>₹</span><input type="number" inputMode="numeric" min="50" max="10000" aria-label="Budget cap in rupees" value={d.budget} onChange={(e) => set({ budget: e.target.value })} /></div></div>
        <p className="hint">Includes delivery and taxes. The whole group can see it.</p></fieldset>
      <fieldset><legend>Craving anything?</legend>
        <div className="tiles">{Object.entries(CRAVINGS).map(([k, t]) => <button key={k} type="button" aria-pressed={d.cravings.includes(k)} onClick={() => set({ cravings: toggle(d.cravings, k), avoid: d.avoid.filter((x) => x !== k) })}><Dish kind={CRAVING_ART[k]} tilt /><span>{t}</span></button>)}</div>
        {d.avoid.length > 0 && <p className="hint">Avoiding {d.avoid.map((x) => CRAVINGS[x]).join(', ')}. <button type="button" className="link" onClick={() => set({ avoid: [] })}>Clear</button></p>}</fieldset>
      <fieldset><legend>What matters?</legend><div className="chips">{Object.entries(WISHES).map(([k, t]) => <button key={k} type="button" className="chip" aria-pressed={d.wishes.includes(k)} onClick={() => set({ wishes: toggle(d.wishes, k).filter((w) => w !== { spicy: 'mild', mild: 'spicy', cheap: 'fancy', fancy: 'cheap' }[k]) })}>{t}</button>)}</div></fieldset>
      {radio('Where?', MODES, 'mode')}
      <button className="btn full">Save my picks</button>
    </form>
  );
}
