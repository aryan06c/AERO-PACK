import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  redirects: async () => [
    { source: '/map', destination: '/', permanent: false },
    { source: '/explore', destination: '/more', permanent: false },
  ],
};

export default config;
