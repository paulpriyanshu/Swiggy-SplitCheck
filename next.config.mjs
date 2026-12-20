import os from 'node:os';
import { fileURLToPath } from 'node:url';

// Say which folder is the project. Otherwise a stray lockfile in a parent folder confuses Next.
const root = fileURLToPath(new URL('.', import.meta.url));

// Phones on the same Wi-Fi load the dev server by this address.
const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);

/** @type {import('next').NextConfig} */
export default {
  turbopack: { root },
  outputFileTracingRoot: root,
  devIndicators: false,
  poweredByHeader: false,
  allowedDevOrigins: lan,
  headers: async () => [{ source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'X-Frame-Options', value: 'SAMEORIGIN' }] }],
};
