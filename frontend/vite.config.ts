import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.VITE_DEV_API_TARGET || 'http://127.0.0.1:3000'
  return {
    plugins: [react()],
    server: {
      proxy: Object.fromEntries([
        '/health', '/auth', '^/admin/(dashboard|customers|analytics|orders|delivery-partners|delivery-assignable-orders|product-submissions|analysts|analyst-activity|audit-logs)', '^/analyst/(profile|dashboard|products|submissions|stores|inventory|import|uploads|reports|activity)', '/uploads', '/products', '/orders', '/bundles', '/stores',
        '/delivery-partners', '/delivery-assignments', '/dark-stores', '/notifications',
        '/audit-logs', '/payments',
      ].map((path) => [path, { target, changeOrigin: true }])),
    },
  }
})
