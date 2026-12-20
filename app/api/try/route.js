// The "Try it" chat: one tab plays three friends (see src/hub.js).
import { after } from 'next/server';
import { preview } from '@/src/hub';
import { guard, ipOf } from '@/src/limits';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req) {
  const slow = guard(req, 'try', { lines: [] }); if (slow) return slow;
  const d = await req.json().catch(() => null);
  if (!d || !['preview', 'preview-say', 'preview-poll'].includes(d.type) || String(d.text ?? '').length > 500) return Response.json({ lines: [] }, { status: 400 });
  return Response.json(await preview(d, after, ipOf(req)));
}
