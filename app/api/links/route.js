// The Telegram link exists only once a real bot is set up.
import { telegramLink } from '@/src/hub';
import { guard } from '@/src/limits';

export const dynamic = 'force-dynamic';
export const GET = async (req) => guard(req, 'read', { telegram: null }) ?? Response.json({ telegram: await telegramLink() });
