// npm run db:setup: creates or updates the tables in db/schema.sql. Safe to run again.
import fs from 'node:fs';
import { neon } from '@neondatabase/serverless';

try { process.loadEnvFile(new URL('../.env.local', import.meta.url)); } catch { /* settings come from the environment */ }
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) { console.log('Set DATABASE_URL first (neon init writes it to .env.local).'); process.exit(1); }
const sql = neon(url);
for (const s of fs.readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map((x) => x.trim()).filter(Boolean)) await sql.query(s);
console.log('The database is ready.');
