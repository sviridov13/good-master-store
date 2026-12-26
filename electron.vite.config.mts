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
    resolve: { alias: sharedAlias },
    build: {
      // Два preload-скрипта: у главного окна и у окна печати. Общий у них только объект
      // с именами IPC-каналов, но в песочнице Electron preload не может подгружать общие
      // части — каждый должен собраться самостоятельным файлом.
      isolatedEntries: true,
      externalizeDeps: false,
      rollupOptions: {
        input: {
          index: fileURLToPath(new URL('src/preload/index.ts', import.meta.url)),
          print: fileURLToPath(new URL('src/preload/print.ts', import.meta.url))
        }
      }
    }
  },
  renderer: {
    resolve: {
      alias: { ...sharedAlias, '@renderer': fileURLToPath(new URL('src/renderer/src', import.meta.url)) }
    },
    // Две страницы: само приложение и документ заказа для печати.
    build: {
      rollupOptions: {
        input: {
          index: fileURLToPath(new URL('src/renderer/index.html', import.meta.url)),
          print: fileURLToPath(new URL('src/renderer/print.html', import.meta.url))
        }
      }
    },
    plugins: [react(), cspPlugin(command === 'serve')]
  }
}))
