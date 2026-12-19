import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

if (isProd && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

export const config = {
  isProd,
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tollywood_auction',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  // Comma-separated list of allowed frontend origins, e.g. https://tal.vercel.app
  clientOrigins: [
    ...(process.env.CLIENT_ORIGINS || 'http://localhost:5173').split(','),
    // Hosting platforms expose the service's own public URL; allow it automatically.
    process.env.RENDER_EXTERNAL_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`,
    process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`,
  ]
    .map((s) => (s || '').trim().replace(/\/$/, ''))
    .filter(Boolean),
  // Public URL of the frontend; used to build invitation links and QR codes.
  clientUrl: process.env.CLIENT_URL || '',
  // Pause between a lot closing and the next movie appearing (ms).
  intermissionMs: Number(process.env.INTERMISSION_MS) || 4500,
  // How long anyone may drop out before counting as offline (covers refreshes and recycled connections).
  hostGraceMs: Number(process.env.HOST_GRACE_MS) || 5000,
  // Vercel cuts every connection at 300 s, so recycle sockets earlier, between movies if possible.
  socketMaxAgeMs: Number(process.env.SOCKET_MAX_AGE_MS) || (process.env.VERCEL ? 230_000 : 0),
  socketForceMs: Number(process.env.SOCKET_FORCE_MS) || 45_000,
};
