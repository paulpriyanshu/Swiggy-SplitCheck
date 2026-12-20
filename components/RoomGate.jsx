'use client';
import { useEffect, useState } from 'react';
import { useRoom } from './RoomProvider';
import Home from './Home';
import Room from './Room';

/** In the room: show it. Been here before: rejoin. New: ask for a name. */
export default function RoomGate({ code }) {
  const { S, code: joined, resume, error } = useRoom();
  const [known, setKnown] = useState(null);
  const here = joined === code;
  // Only when this address opens. Reacting to `here` would drag you back as you move to another group.
  useEffect(() => { setKnown(here || resume(code)); }, [code]);
  if (here && S) return <Room key={code} />;
  if (!here && known === false) return <Home invited={code} />;
  return <p className="waiting" role="status">{error || 'Opening the room…'}</p>;
}
