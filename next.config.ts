import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  outputFileTracingExcludes: {
    '/api/**': ['./src/server/data/**/*'],
  },
  rewrites: async () => [{ source: '/health', destination: '/api/health' }],
  redirects: async () => [
    { source: '/map', destination: '/', permanent: false },
    { source: '/explore', destination: '/more', permanent: false },
  ],
};

export default config;
