import { fileURLToPath } from 'node:url'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

const sharedAlias = { '@shared': fileURLToPath(new URL('src/shared', import.meta.url)) }

/**
 * Политика безопасности содержимого тегом в <head> (Electron загружает файл через file://,
 * так что заголовок ответа добавить некуда). В dev Vite внедряет inline-скрипты для HMR.
 */
function cspPlugin(development: boolean): Plugin {
  const policy = [
    "default-src 'self'",
    `script-src 'self'${development ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    development ? "connect-src 'self' ws://localhost:* ws://127.0.0.1:*" : "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'"
  ].join('; ')
  return {
    name: 'good-store-master:csp',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }
    ]
  }
}

export default defineConfig(({ command }) => ({
  main: {
    resolve: { alias: sharedAlias }
  },
  preload: {
    resolve: { alias: sharedAlias }
  },
  renderer: {
    resolve: {
      alias: { ...sharedAlias, '@renderer': fileURLToPath(new URL('src/renderer/src', import.meta.url)) }
    },
    plugins: [react(), cspPlugin(command === 'serve')]
  }
}))
