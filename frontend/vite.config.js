import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  esbuild: {
    loader: 'jsx',
    include: /src\/.*\.js$/,
    exclude: [],
  },
  optimizeDeps: {
    esbuildOptions: {
      loader: { '.js': 'jsx' },
    },
  },
  server: {
    // Listen on the LAN so judges' phones can reach the dev server.
    host: true,
    port: 3000,
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:8081',
        changeOrigin: true,
        // Pass each device's address on, so sign-in limits and the audit trail see the phone,
        // not this proxy.
        xfwd: true,
      },
    },
  },
  build: {
    outDir: 'build',
  },
});
