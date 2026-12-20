'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { store } from '@/lib/store';
import { memory, whatIDid } from '@/lib/memory';

const Ctx = createContext(null);
export const useRoom = () => useContext(Ctx);

const EMPTY = { code: null, S: null, messages: [], shareHost: null, swaps: null, created: false, token: null, earlier: [], activity: [], clearedTo: 0 };
/** After you clear a chat, only newer messages show, plus the vote or order that's still open. */
const shown = ({ S, messages, clearedTo }) => (clearedTo ? messages.filter((m) => m.at > clearedTo || (m.proposal && m.proposal === S?.proposal?.id && !S.plan) || (m.plan && m.plan === S?.plan?.id)) : messages);
function reduce(s, d) {
  switch (d.type) {
    case 'joined': return { ...EMPTY, code: d.code, shareHost: d.shareHost, messages: d.messages, created: d.created, token: d.token, earlier: d.earlier, activity: d.activity, clearedTo: d.clearedTo };
    case 'state': return { ...s, S: d.state, activity: [...s.activity, ...whatIDid(s.S, d.state).map((text) => ({ at: Date.now(), text }))], swaps: d.state.proposal?.options.some((o) => o.id === s.swaps?.option) ? s.swaps : null };
    case 'message': return s.messages.some((m) => m.id === d.message.id) ? s : { ...s, messages: [...s.messages, { ...d.message, fresh: true }] };
    case 'stream': return { ...s, messages: s.messages.map((m) => (m.id === d.id ? { ...m, text: d.text, streaming: !d.done } : m)) };
    case 'swaps': return { ...s, swaps: { option: d.option, dishes: d.dishes } };
    case 'close-swaps': return { ...s, swaps: null };
    case 'clear-chat': return { ...s, earlier: [], clearedTo: s.messages.at(-1)?.at ?? s.clearedTo };
    case 'clear-activity': return { ...s, activity: [] };
    case 'reset': return EMPTY;
    default: return s;
  }
}

/** Keeps the room connection alive across pages and hands its state to the UI. */
export default function RoomProvider({ children }) {
  const router = useRouter();
  const [room, dispatch] = useReducer(reduce, EMPTY);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [groups, setGroups] = useState([]);
  useEffect(() => { try { setGroups(JSON.parse(store.get('groups')) ?? []); } catch { /* none yet */ } }, []);
  const name = room.S?.name;
  useEffect(() => { if (room.code && name) setGroups((g) => { const n = [...g.filter((x) => x.code !== room.code), { code: room.code, name }]; store.set('groups', JSON.stringify(n)); return n; }); }, [room.code, name]);
  const net = useRef({ ws: null, retry: 0, entering: null, code: null, token: null, preset: null, timer: null });

  // Keep this browser's copy up to date. It's written shortly after things settle, and when the tab closes.
  const live = useRef(room); live.current = room;
  const write = useCallback(() => {
    const { code, token, S, earlier, activity, clearedTo } = live.current; if (!S || !token) return;
    const me = S.people.find((p) => p.id === S.me.id);
    memory.save({ code, token, me: S.me.id, name: me?.name, persona: me?.persona, group: S.name, needs: S.me.needs, messages: [...earlier, ...shown(live.current)], activity, clearedTo });
  }, []);
  useEffect(() => { if (!room.S) return; const t = setTimeout(write, 200); return () => clearTimeout(t); }, [room.messages, room.activity, room.clearedTo, room.S?.name, room.S?.me.needs, write]);
  useEffect(() => { addEventListener('pagehide', write); return () => removeEventListener('pagehide', write); }, [write]);

  const say = useCallback((text) => setToast({ text, at: Date.now() }), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 4200); return () => clearTimeout(t); }, [toast]);

  const api = useMemo(() => {
    const n = net.current;
    const send = (d) => {
      if (n.ws?.readyState === 1) { n.ws.send(JSON.stringify(d)); return true; }
      say('Not connected. Trying again…'); return false;
    };
    const forget = (code) => setGroups((g) => { const n = g.filter((x) => x.code !== code); store.set('groups', JSON.stringify(n)); return n; });
    const goHome = (text) => {
      if (n.code ?? n.entering?.code) forget(n.code ?? n.entering.code);
      Object.assign(n, { entering: null, code: null, token: null, preset: null });
      clearTimeout(n.timer); const ws = n.ws; n.ws = null; ws?.close();
      dispatch({ type: 'reset' }); setOffline(false); setError(text ?? ''); router.push('/');
    };
    const receive = (d) => {
      if (d.type === 'joined') {
        const preset = n.preset, created = n.entering?.type === 'create';
        Object.assign(n, { entering: null, code: d.code, token: d.token, preset: null });
        store.set('token:' + d.code, d.token); setOffline(false); setError('');
        const old = memory.find(d.code, d.token), seen = new Set(d.messages.map((m) => m.id));
        dispatch({ ...d, created, clearedTo: old?.clearedTo ?? 0, earlier: (old?.messages ?? []).filter((m) => !seen.has(m.id)), activity: [...(old?.activity ?? []), ...(old ? [] : [{ at: Date.now(), text: created ? 'Created this group' : 'Joined this group' }])] }); router.push('/r/' + d.code);
        if (preset) send({ type: 'needs', needs: preset });
      } else if (d.type === 'error') { if (n.code) say(d.text); else { n.entering = null; setError(d.text); } }
      else if (d.type === 'no-room' || d.type === 'removed') {
        const code = n.code ?? n.entering?.code; if (code) store.del('token:' + code);
        const text = d.type === 'removed' ? 'You were removed from that room while offline.' : n.entering?.token || n.code ? 'That room has closed. Start a new one.' : d.text;
        if (n.code || n.entering?.token) goHome(text); else { n.entering = null; setError(text); }
      } else dispatch(d);
    };
    const connect = () => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      n.ws = ws;
      ws.onopen = () => {
        n.retry = 0;
        if (n.entering) send(n.entering); else if (n.code) { // the server may have restarted: bring the group back with what this tab knows
          const { S } = live.current, me = S?.people.find((p) => p.id === S.me.id); write();
          send({ type: 'join', code: n.code, token: n.token, name: me?.name ?? store.get('name') ?? '', revive: S && { needs: S.me.needs, group: S.name } });
        }
      };
      ws.onmessage = (e) => { if (n.ws === ws) receive(JSON.parse(e.data)); };
      ws.onclose = () => {
        if (n.ws !== ws) return;
        n.ws = null; if (n.code) setOffline(true);
        if (n.code || n.entering) n.timer = setTimeout(connect, Math.min(8000, 500 * 2 ** n.retry++));
      };
    };
    const enter = (d, preset = null) => {
      if (n.code) { write(); const ws = n.ws; n.ws = null; n.code = n.token = null; clearTimeout(n.timer); ws?.close(); } // one group at a time
      setError(''); n.entering = d; n.preset = preset;
      if (d.name) store.set('name', d.name);
      if (n.ws?.readyState === 1) send(d); else if (!n.ws) connect();
    };
    return {
      send, goHome, say,
      create: (name, preset) => enter({ type: 'create', name }, preset),
      join: (name, code) => enter({ type: 'join', name, code }),
      /** Pick up where this tab left off. Returns false if it never joined this room. */
      resume: (code) => {
        const token = store.get('token:' + code), e = token && memory.find(code, token);
        if (token && !n.entering) enter({ type: 'join', code, token, name: e?.name ?? store.get('name') ?? '', revive: e && { needs: e.needs, group: e.group } });
        return !!token;
      },
      /** Come back from the saved copy, as the same person. */
      continueAs: (e) => enter({ type: 'join', code: e.code, token: e.token, name: e.name, revive: { needs: e.needs, group: e.group } }),
      clearChat: () => { dispatch({ type: 'clear-chat' }); say('Chat cleared for you. New messages will be saved.'); },
      clearActivity: () => dispatch({ type: 'clear-activity' }),
      leave: () => { write(); if (n.code) store.del('token:' + n.code); send({ type: 'leave' }); goHome(); },
      openGroup: (code) => router.push('/r/' + code),
      closeSwaps: () => dispatch({ type: 'close-swaps' }),
      fail: setError,
    };
  }, [router, say, write]);

  const visible = useMemo(() => shown(room), [room.messages, room.clearedTo, room.S?.proposal?.id, room.S?.plan?.id]);

  return (
    <Ctx.Provider value={{ ...room, ...api, messages: visible, groups, offline, error }}>
      {children}
      <div className="toast" role="status" aria-live="polite" data-on={!!toast}>{toast?.text}</div>
    </Ctx.Provider>
  );
}
