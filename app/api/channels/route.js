import { channelCreate, channels } from '@/src/hub';
import { guard, ipOf } from '@/src/limits';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const slow = guard(req, 'read'); if (slow) return slow;
  const who = new URL(req.url).searchParams.get('who');
  return Response.json((await channels()).all(who));
}
export async function POST(req) {
  const slow = guard(req, 'channelWrite'); if (slow) return slow;
  try { return Response.json(await channelCreate(await req.json(), ipOf(req))); }
  catch (e) { return Response.json({ error: e.constructor.name === 'UserError' ? e.message : 'That didn’t work. Try again.' }, { status: 400 }); }
}
