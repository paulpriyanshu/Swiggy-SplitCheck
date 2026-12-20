// Follows and posting keys belong to this browser.
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* blocked */ } };
export const whoAmI = () => { let id = read('who', null); if (!id) { id = Math.random().toString(36).slice(2) + Date.now().toString(36); write('who', id); } return id; };
export const keyFor = (id) => read('channel-keys', {})[id];
export const keepKey = (id, key) => write('channel-keys', { ...read('channel-keys', {}), [id]: key });
export const ask = async (url, body) => {
  const r = await fetch(url, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error ?? 'That didn’t work. Try again.'); return d;
};
export const ago = (at) => { const m = Math.max(0, Math.round((Date.now() - at) / 60000)); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
