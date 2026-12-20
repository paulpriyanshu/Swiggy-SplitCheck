import path from 'node:path';
import { Ollama } from './ollama.js';
import { Gemini } from './gemini.js';

/** Production means a Vercel deployment, or `npm run prod`. `npm run dev` and `npm start` stay on Ollama, so testing can't spend the quota. */
export const isProd = (env = process.env) => !!env.VERCEL || env.SPLITCHECK_PROD === '1';
/** Gemini in production, Ollama everywhere else. A key alone never turns Gemini on, so testing can't spend it. */
// ponytail: without `dir` the daily count lives in each server instance, so on Vercel it's per instance. Google's own 429s still stop overuse.
export const pickModel = ({ prod, dir = null }) => (prod ? new Gemini({ file: dir && path.join(dir, 'data', 'gemini-usage.json') }) : new Ollama());
