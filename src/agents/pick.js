import path from 'node:path';
import { Ollama } from './ollama.js';
import { Gemini } from './gemini.js';

/** Production means `npm run prod`, or a host that starts the server with NODE_ENV=production. */
export const isProd = (argv = process.argv, env = process.env) => argv.includes('--prod') || (env.NODE_ENV === 'production' && !argv.includes('--dev'));
/** Reads .env.local on the server. Settings that are already in the environment win. */
export const loadKeys = (dir) => { try { process.loadEnvFile(path.join(dir, '.env.local')); } catch { /* no such file */ } };
/** Gemini in production, Ollama everywhere else. A key alone never turns Gemini on, so testing can't spend it. */
export const pickModel = ({ prod, dir = '.' }) => (prod ? new Gemini({ file: path.join(dir, 'data', 'gemini-usage.json') }) : new Ollama());
