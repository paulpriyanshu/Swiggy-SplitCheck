// Telegram sends every message in a group with the bot here. Run `npm run telegram -- https://your.app` once to connect it.
import { after } from 'next/server';
import { telegram } from '@/src/hub';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req) {
  // Only Telegram knows the secret, so nobody else can speak for a group.
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get('x-telegram-bot-api-secret-token') !== secret) return new Response(null, { status: 401 });
  const u = await req.json().catch(() => null);
  if (u) await telegram(u, after).catch(console.error); // always 200, or Telegram sends the same update again and again
  return new Response(null, { status: 200 });
}
