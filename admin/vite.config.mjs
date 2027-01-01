import { defineConfig } from 'vite';
export default defineConfig({
  server: {
    proxy: {
      '^/(api/|products$|stock$|orders$|sales$|barter$|finance$|$)':
        process.env.ADMIN_BACKEND || 'http://127.0.0.1:5001',
    },
  },
  plugins: [
    {
      name: 'dashboard-route',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/dashboard') req.url = '/dashboard.html';
          next();
        });
      },
    },
  ],
  build: { emptyOutDir: false, assetsInlineLimit: 1000000, rollupOptions: { input: 'dashboard.html' } },
});
