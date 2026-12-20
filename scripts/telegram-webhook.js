// npm run telegram -- https://your-app.vercel.app
// Tells Telegram where to send group messages. Needs TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET (any long random text,
// the same value as on the host).
import { telegramApi } from '../src/bridges/telegram.js';

try { process.loadEnvFile(new URL('../.env.local', import.meta.url)); } catch { /* settings come from the environment */ }
const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret } = process.env, site = process.argv[2];
if (!token || !secret || !/^https:\/\//.test(site ?? '')) { console.log('Usage: npm run telegram -- https://your.app (with TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET set)'); process.exit(1); }
const call = telegramApi(token);
await call('setWebhook', { url: new URL('/api/telegram', site).href, secret_token: secret, allowed_updates: ['message', 'callback_query'] });
console.log(`Telegram now sends @${(await call('getMe')).username}'s group messages to ${site}.`);
