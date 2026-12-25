import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { pool } from './db';
import { env } from './env';
import { registerGraphql } from './graphql';

const app = Fastify({
  logger: { level: env.isProduction ? 'info' : 'debug' },
  trustProxy: env.isProduction, // Render terminates TLS; the rate limiter keys on the real client IP
});

// why: pg emits 'error' on the pool when the server drops an idle connection (Neon does this when
// it suspends); with no listener Node treats that as an uncaught exception and exits.
pool.on('error', err => app.log.error({ err }, 'idle postgres connection dropped'));

await app.register(cookie, { secret: env.cookieSecret });
await app.register(rateLimit, { global: false });
await registerGraphql(app);

// Single origin: serve the built web bundle next to the API so cookies and WSS just work.
// In dev the bundle usually does not exist and Vite serves the app with a proxy instead.
const webDist = fileURLToPath(new URL('../../web/dist/', import.meta.url));
if (existsSync(webDist)) {
  await app.register(fastifyStatic, {
    root: webDist,
    wildcard: false,
    index: 'index.html',
    cacheControl: false,
    // Vite puts a content hash in every name under /assets; everything else must revalidate.
    setHeaders: (res, path) =>
      void res.setHeader(
        'cache-control',
        path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
      ),
  });
  app.setNotFoundHandler((request, reply) => {
    // A missing asset is a 404, not the app: a stale tab must not run index.html as JavaScript.
    if (request.method === 'GET' && !/^\/(graphql|assets\/)/.test(request.url)) {
      return reply.sendFile('index.html'); // SPA fallback for /b/:slug
    }
    return reply.code(404).send({ error: 'Not found' });
  });
  app.log.info({ webDist }, 'serving web bundle');
}

await app.listen({ port: env.port, host: '0.0.0.0' });
