// The Telegram link exists only once a real bot is running.
export const dynamic = 'force-dynamic';
export const GET = () => Response.json({ telegram: globalThis.splitcheck.telegram.link });
