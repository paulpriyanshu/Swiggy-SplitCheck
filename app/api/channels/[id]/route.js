import { after } from 'next/server';
import { channelPost, channels } from '@/src/hub';
import { guard } from '@/src/limits';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const fail = (e) => Response.json({ error: e.constructor.name === 'UserError' ? e.message : 'That didn’t work. Try again.' }, { status: 400 });

export async function GET(req, { params }) {
  const slow = guard(req, 'read'); if (slow) return slow;
  try { const ch = await channels(); return Response.json(ch.view(ch.get((await params).id), new URL(req.url).searchParams.get('who'))); } catch (e) { return fail(e); }
}
export async function POST(req, { params }) {
  const slow = guard(req, 'channelWrite'); if (slow) return slow;
  try { return Response.json(await channelPost((await params).id, await req.json(), after)); } catch (e) { return fail(e); }
}
