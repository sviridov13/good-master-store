import { app, BrowserWindow, dialog, nativeTheme } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { BackupStore } from './backup-store'
import { registerBackupIpc, BackupService } from './backup'
import { Database } from './db'
import { registerIpc } from './ipc'
import { adoptLegacyDatabase } from './legacy-data'
import { restrictNavigation } from './navigation'
import { registerPrintIpc } from './print'
import { StoreRepository } from './repository'

const APP_NAME = 'good-store-master'
const APP_TITLE = 'Хороший мастер'
const DB_FILE = 'good-store-master.db'
/** Настройки резервного копирования и память о копиях — в папке данных, рядом с базой. */
const BACKUP_SETTINGS_FILE = 'backup.json'

// Папка данных задаётся явно: иначе её имя зависит от того, как называется package.json
// в dev- и в упакованном приложении. Переменная GOOD_STORE_MASTER_DATA_DIR позволяет вынести
// базу в другое место (например, на общий диск).
const customDataDir = process.env.GOOD_STORE_MASTER_DATA_DIR
const userDataDir = customDataDir ? path.resolve(customDataDir) : path.join(app.getPath('appData'), APP_NAME)
const dbFile = path.join(userDataDir, DB_FILE)

/**
 * Назначает папку данных. Должно произойти до захвата одиночного экземпляра: замок Electron
 * привязан к папке данных, поэтому с другой папкой (GOOD_STORE_MASTER_DATA_DIR) приложение
 * запускается рядом с основным, а с той же — не запускается дважды.
 */
function useDataDir(): boolean {
  try {
    fs.mkdirSync(userDataDir, { recursive: true })
    app.setPath('userData', userDataDir)
    return true
  } catch (err) {
    dialog.showErrorBox('Запуск невозможен', err instanceof Error ? err.message : String(err))
    return false
  }
}

// Раньше приложение называлось PartsDesk и хранило базу в другой папке.
// При первом запуске под новым именем база переносится оттуда — только в стандартную папку данных:
// если папка задана вручную, пользователь сам решает, что в ней лежит.
const LEGACY_DB_FILE = path.join(app.getPath('appData'), 'PartsDesk', 'partsdesk.db')

let mainWindow: BrowserWindow | null = null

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

  mainWindow = win
  win.once('ready-to-show', () => win.show())
  win.on('closed', () => {
    mainWindow = null
  })
  restrictNavigation(win)

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(path.join(__dirname, '../renderer/index.html'))
}

async function bootstrap(): Promise<void> {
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
  const database = new Database(dbFile)
  const repo = new StoreRepository(database)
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
  registerPrintIpc(repo, () => mainWindow)
  registerBackupIpc(new BackupService(database, new BackupStore(path.join(userDataDir, BACKUP_SETTINGS_FILE))), () => mainWindow)
  createWindow()

  app.on('activate', () => {
    if (!mainWindow) createWindow()
  })
}

if (!useDataDir() || !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    // Окно печати — дочернее: достаточно показать главное.
    const win = mainWindow ?? BrowserWindow.getAllWindows()[0]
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
