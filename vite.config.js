import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { coach } from './server/coach.mjs'

export default defineConfig({
  base: './',
  // claude-share 是 Claude 页面自带的分享按钮，别处不显示
  plugins: [vue({ template: { compilerOptions: { isCustomElement: (t) => t.startsWith('claude-') } } }), { name: 'coach', configureServer(s) { s.middlewares.use('/api/coach', coach) }, configurePreviewServer(s) { s.middlewares.use('/api/coach', coach) } }],
  build: { target: 'es2022', assetsInlineLimit: 200000, cssCodeSplit: false, chunkSizeWarningLimit: 900 },
})
