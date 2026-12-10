import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Site de projeto do GitHub Pages: os assets precisam ser servidos sob
  // o subcaminho do repositório, senão o navegador resolve /assets/... na
  // raiz do domínio (404) e a página fica branca.
  base: '/Or-amento-familiar-Johnny949/',
  plugins: [
    react(),
    VitePWA({
      // O manifest continua sendo o arquivo existente em
      // public/manifest.webmanifest (referenciado no index.html) —
      // o plugin NÃO gera um segundo manifest.
      manifest: false,
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icon.svg', 'icon-192.png', 'icon-512.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        navigateFallback: 'index.html',
      },
    }),
  ],
})
