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
    process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`,
  ]
    .map((s) => (s || '').trim().replace(/\/$/, ''))
    .filter(Boolean),
  // Public URL of the frontend; used to build invitation links and QR codes.
  clientUrl: process.env.CLIENT_URL || '',
  // Pause between a lot closing and the next movie appearing (ms).
  intermissionMs: Number(process.env.INTERMISSION_MS) || 4500,
  // Grace period before pausing when the host disconnects (covers page refreshes).
  hostGraceMs: Number(process.env.HOST_GRACE_MS) || 2500,
};
