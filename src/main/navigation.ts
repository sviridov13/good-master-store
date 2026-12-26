import { shell, type BrowserWindow } from 'electron'

/**
 * Приложение полностью локальное: никаких переходов и всплывающих окон.
 * Исключения — адрес самого приложения на dev-сервере Vite (перезагрузка при разработке)
 * и обычные ссылки http(s): они открываются в браузере.
 */
export function restrictNavigation(win: BrowserWindow): void {
  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (rendererUrl && url.startsWith(rendererUrl)) return
    event.preventDefault()
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
  })
}
