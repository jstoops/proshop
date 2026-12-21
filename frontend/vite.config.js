import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    // The backend runs separately in development (npm run server)
    proxy: {
      '/api': 'http://localhost:5000',
      '/uploads': 'http://localhost:5000',
    },
  },
  build: {
    // The backend serves frontend/build in production (backend/app.js)
    outDir: 'build',
  },
  test: {
    environment: 'jsdom',
    // describe/test/expect/vi without imports, as the tests had with Jest
    globals: true,
    setupFiles: './src/setupTests.js',
    // Pages show dates in the viewer's time zone, so fix it: the tests then
    // expect the same dates on every computer
    env: { TZ: 'UTC' },
    // Fails the run if coverage drops below today's levels
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/**/*.test.{js,jsx}', 'src/setupTests.js', 'src/testUtils.jsx'],
      thresholds: {
        statements: 98,
        branches: 97,
        functions: 96,
        lines: 97,
      },
    },
  },
});
