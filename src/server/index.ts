import http from 'node:http';
import nextEnv from '@next/env';
import next from 'next';

const dev = process.argv.includes('--dev');
if (!process.env.NODE_ENV) {
  Object.assign(process.env, { NODE_ENV: dev ? 'development' : 'production' });
}
nextEnv.loadEnvConfig(process.cwd(), dev);

const port = Number(process.env.PORT || 3000);
const hostname = process.env.HOST || '0.0.0.0';
const server = http.createServer();
const web = next({ dev, hostname, port, httpServer: server });

async function start() {
  const { createAeroPackApp } = await import('./server.js');
  const { initRealtimeHub } = await import('./realtime/hub.js');
  await web.prepare();
  const api = await createAeroPackApp();
  const render = web.getRequestHandler();

  server.on('request', (req, res) => {
    const pathname = req.url?.split('?', 1)[0];
    if (pathname === '/health' || pathname === '/api' || pathname?.startsWith('/api/')) {
      api(req, res);
      return;
    }
    render(req, res).catch((error) => {
      console.error('[AeroPack] Next.js request failed:', error);
      if (res.headersSent) {
        res.destroy();
      } else {
        res.writeHead(500).end('Internal server error');
      }
    });
  });

  initRealtimeHub(server);
  server.listen(port, hostname, () => {
    console.log(`[AeroPack] Listening on http://${hostname === '0.0.0.0' ? 'localhost' : hostname}:${port}`);
  });
}

server.on('error', (error) => {
  console.error('[AeroPack] Server error:', error);
  process.exit(1);
});

start().catch((error) => {
  console.error('[AeroPack] Startup failed:', error);
  process.exit(1);
});
