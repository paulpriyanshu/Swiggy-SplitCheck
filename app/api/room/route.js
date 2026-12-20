// The live room: every action and every check-in from the web app comes here (see src/hub.js).
import { after } from 'next/server';
import { handle } from '@/src/hub';
import { guard, ipOf } from '@/src/limits';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // the agents can keep working this long after the reply

export async function POST(req) {
  const slow = guard(req, 'room', { frames: [{ type: 'error', text: 'Too many requests from your network. Wait a minute.' }] }); if (slow) return slow;
  const body = await req.text();
  if (body.length > 8 * 1024) return Response.json({ frames: [{ type: 'error', text: 'That message is too long.' }] }, { status: 413 });
  let d; try { d = JSON.parse(body); } catch { return Response.json({ frames: [] }, { status: 400 }); }
  return Response.json(await handle(d ?? {}, after, ipOf(req)));
}
