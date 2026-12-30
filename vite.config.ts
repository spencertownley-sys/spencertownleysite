import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Preloads the Room's body font (Nunito, latin). Without it the font is only found once the
 * CSS and the app's code have run, and panel text reflows when it arrives (CLS on /work).
 */
function preloadBodyFont(): Plugin {
  return {
    name: 'preload-body-font',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const file = Object.keys(ctx.bundle ?? {}).find((f) => /nunito-latin-wght-normal-[\w-]+\.woff2$/.test(f))
        if (!file) return []
        return [{ tag: 'link', attrs: { rel: 'preload', href: `/${file}`, as: 'font', type: 'font/woff2', crossorigin: '' }, injectTo: 'head' }]
      },
    },
  }
}

export default defineConfig({
  plugins: [react(), preloadBodyFont()],
  build: {
    target: 'es2022',
    // Keep images and fonts as separate cacheable files.
    assetsInlineLimit: 0,
  },
})
