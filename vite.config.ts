import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

// GitHub Pages sirve el sitio en /Portafolio/; Vercel y otros hosts, en la raíz.
const base = process.env.VERCEL ? '/' : '/Portafolio/'

// GitHub Pages no permite cabeceras HTTP propias: la CSP va como <meta http-equiv>.
// Solo se inyecta en build (y por ende en `vite preview`): en dev, @vitejs/plugin-react
// mete un <script> inline para React Refresh que una CSP estricta bloquearía.
// - style-src 'unsafe-inline': force-graph/float-tooltip inyectan <style> en runtime.
// - img-src https:: imágenes y badges de los README de terceros (rehype-sanitize solo deja http/https).
// - frame-ancestors / report-uri no se soportan en <meta>; no se incluyen.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  'upgrade-insecure-requests',
].join('; ')

function contentSecurityPolicy(): Plugin {
  return {
    name: 'portafolio:csp-meta',
    apply: 'build',
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
          injectTo: 'head-prepend',
        },
      ]
    },
  }
}

export default defineConfig({
  base,
  plugins: [react(), contentSecurityPolicy()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    sourcemap: false,
  },
})
