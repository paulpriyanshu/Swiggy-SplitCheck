// Rate limits, in two layers.
// 1. allowHere: per server instance, in memory, checked before any database query, so one address flooding us costs nothing.
// 2. allowAll (in hub.js): shared by every instance, in Postgres, for things that create data or spend Gemini quota.
// Volumetric DDoS (many addresses at once) is Vercel's job: its platform mitigation sits in front of all of this.

// [how many, per how many seconds]. A hostel or office Wi-Fi shares one address, so the per-address numbers are generous.
export const LIMITS = {
  room: [600, 60],          // check-ins and actions per address. One open tab checks in 40 times a minute
  try: [90, 60],            // the Try-it chat, per address
  read: [120, 60],          // home page data, channel lists, links
  channelWrite: [30, 60],   // channel posts and follows, per address
  newRoom: [30, 3600],      // rooms (and brought-back rooms) started per address
  newRoomAll: [300, 60],    // rooms started by everyone together
  newPreview: [15, 3600],   // Try-it chats started per address
  newChannel: [5, 3600],    // channels made per address
  aiPerRoom: [40, 600],     // model calls one group can use; after that the instant reader answers alone
};

const hits = new Map(); let swept = Date.now();
/** Up to `max` calls per `secs` for `key`, counted on this server instance only. */
export function allowHere(key, [max, secs]) {
  const now = Date.now();
  if (now - swept > 60e3 || hits.size > 50000) { swept = now; for (const [k, v] of hits) if (v.until < now) hits.delete(k); if (hits.size > 50000) hits.clear(); }
  let h = hits.get(key); if (!h || h.until < now) hits.set(key, (h = { n: 0, until: now + secs * 1000 }));
  return ++h.n <= max;
}

/** The caller's address. Vercel sets these headers itself, so a client can't fake them there. */
export const ipOf = (req) => req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';

export const tooMany = (body = {}) => Response.json(body, { status: 429, headers: { 'retry-after': '60' } });
const SLOW = 'Too many requests from your network. Wait a minute and try again.';
/** For a route: null when the address is within `rule`, or the 429 to send back. */
export const guard = (req, name, body = { error: SLOW }) => (allowHere(`${name}:${ipOf(req)}`, LIMITS[name]) ? null : tooMany(body));
