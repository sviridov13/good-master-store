import { app, BrowserWindow, dialog, nativeTheme, shell } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { Database } from './db'
import { registerIpc } from './ipc'
import { adoptLegacyDatabase } from './legacy-data'
import { StoreRepository } from './repository'

const APP_NAME = 'good-store-master'
const APP_TITLE = 'Заказы автозапчастей'
const DB_FILE = 'good-store-master.db'

// Папка данных задаётся явно: иначе её имя зависит от того, как называется package.json
// в dev- и в упакованном приложении. Переменная GOOD_STORE_MASTER_DATA_DIR позволяет вынести
// базу в другое место (например, на общий диск).
const customDataDir = process.env.GOOD_STORE_MASTER_DATA_DIR
const userDataDir = customDataDir ? path.resolve(customDataDir) : path.join(app.getPath('appData'), APP_NAME)
const dbFile = path.join(userDataDir, DB_FILE)

// Раньше приложение называлось PartsDesk и хранило базу в другой папке.
// При первом запуске под новым именем база переносится оттуда — только в стандартную папку данных:
// если папка задана вручную, пользователь сам решает, что в ней лежит.
const LEGACY_DB_FILE = path.join(app.getPath('appData'), 'PartsDesk', 'partsdesk.db')

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 980,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    title: APP_TITLE,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#111418' : '#f4f6f9',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js')
    }
  })

  win.once('ready-to-show', () => win.show())

  // Приложение полностью локальное: никаких переходов и всплывающих окон.
  // Исключение — адрес самого приложения на dev-сервере Vite (перезагрузка при разработке).
  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (rendererUrl && url.startsWith(rendererUrl)) return
    event.preventDefault()
  })

  if (rendererUrl) void win.loadURL(rendererUrl)
  else void win.loadFile(path.join(__dirname, '../renderer/index.html'))
}

async function bootstrap(): Promise<void> {
  try {
    fs.mkdirSync(userDataDir, { recursive: true })
    app.setPath('userData', userDataDir)
  } catch (err) {
    dialog.showErrorBox('Запуск невозможен', err instanceof Error ? err.message : String(err))
    app.quit()
    return
  }

  if (!customDataDir) {
    try {
      await adoptLegacyDatabase(LEGACY_DB_FILE, userDataDir, DB_FILE)
    } catch (err) {
      // Прежняя база остаётся на месте, данные не потеряны. Продолжаем с пустой базой
      // и говорим, где лежит старая.
      console.error(err)
      dialog.showErrorBox(
        'Не удалось перенести данные прежней версии',
        `${err instanceof Error ? err.message : String(err)}\n\nРаньше введённые заказы остались в файле:\n${LEGACY_DB_FILE}\n\nЧтобы перенести их вручную, закройте приложение и скопируйте этот файл в:\n${dbFile}`
      )
    }
  }

  // Окно открывается только после готовности базы — иначе первый запрос интерфейса
  // может прийти раньше, чем созданы таблицы.
  const repo = new StoreRepository(new Database(dbFile))
  try {
    await repo.init()
  } catch (err) {
    console.error(err)
    dialog.showErrorBox(
      'Не удалось открыть базу данных',
      `${err instanceof Error ? err.message : String(err)}\n\nФайл базы данных:\n${dbFile}`
    )
    app.quit()
    return
  }

  registerIpc(repo)
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady().then(bootstrap).catch((err: unknown) => {
    console.error(err)
    dialog.showErrorBox('Запуск невозможен', err instanceof Error ? err.message : String(err))
    app.quit()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
