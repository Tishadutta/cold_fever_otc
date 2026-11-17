import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'

const frontendRoot = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, frontendRoot, 'VITE_')
  const apiBaseUrl = env.VITE_API_BASE_URL?.replace(/\/$/, '')

  if (command === 'build') {
    if (!apiBaseUrl) {
      throw new Error('Set VITE_API_BASE_URL to the deployed HTTPS API origin before building the mobile app.')
    }
    const apiUrl = new URL(apiBaseUrl)
    if (apiUrl.protocol !== 'https:') {
      throw new Error('The mobile app requires an HTTPS API URL.')
    }
  }

  return {
    root: resolve(frontendRoot, 'mobile'),
    envDir: frontendRoot,
    base: './',
    publicDir: resolve(frontendRoot, 'public'),
    plugins: [react()],
    build: {
      outDir: resolve(frontendRoot, 'dist-mobile'),
      emptyOutDir: true,
    },
  }
})
