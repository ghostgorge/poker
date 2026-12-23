import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { coach } from './server/coach.mjs'

export default defineConfig({
  base: './',
  plugins: [vue(), { name: 'coach', configureServer(s) { s.middlewares.use('/api/coach', coach) }, configurePreviewServer(s) { s.middlewares.use('/api/coach', coach) } }],
  build: { target: 'es2022', assetsInlineLimit: 200000, cssCodeSplit: false, chunkSizeWarningLimit: 900 },
})
