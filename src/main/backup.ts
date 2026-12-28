import { app, ipcMain } from 'electron'
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { IPC } from '@shared/ipc'
import type { IpcResult } from '@shared/ipc'
import { CLIENT_ID_PATTERN } from '@shared/backup'
import type { BackupInfo, BackupResult, BackupSettingsInput, YandexDiskInfo } from '@shared/types'
import type { BackupStore } from './backup-store'
import type { Database } from './db'
import { ValidationError } from './repository'
import { YandexDisk, YandexDiskError } from './yandex-disk'
import { YandexOAuthWindow } from './yandex-oauth'
import { createZip } from './zip'

/** Папка на Диске, куда складываются копии. */
export const BACKUP_FOLDER = 'disk:/Backups/good-store-master'
const DB_ENTRY = 'good-store-master.db'
const INFO_ENTRY = 'backup-info.json'
const NAME_PATTERN = /^good-store-master-backup-(\d{4}-\d{2}-\d{2}-\d{4})\.zip$/
const DAY_MS = 24 * 60 * 60 * 1000
const MIN_KEEP_COUNT = 1
const MAX_KEEP_COUNT = 200

const pad = (value: number): string => String(value).padStart(2, '0')

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

/** Имя копии с датой и временем по местному времени: так копии сортируются от новых к старым. */
export function backupName(date: Date): string {
  return `good-store-master-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.zip`
}

/**
 * Цельный снимок базы в отдельный файл. База всё это время открыта приложением, и просто
 * скопировать её файл нельзя: снимок делает сам SQLite (VACUUM INTO) — через общую очередь
 * запросов приложения, чтобы не пересечься с записью заказа. Возвращает версию схемы.
 */
async function snapshotDatabase(database: Database, target: string): Promise<number> {
  await database.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`)
  const row = await database.get<{ user_version: number }>('PRAGMA user_version', [])
  return row?.user_version ?? 0
}

/** Архив копии: снимок базы и рядом описание — версия приложения и схемы, дата. */
async function createArchive(database: Database): Promise<{ buffer: Buffer; name: string; schemaVersion: number }> {
  const now = new Date()
  const tempDir = fs.mkdtempSync(path.join(app.getPath('temp'), 'good-store-master-backup-'))
  try {
    const snapshot = path.join(tempDir, 'snapshot.db')
    const schemaVersion = await snapshotDatabase(database, snapshot)
    const info = JSON.stringify(
      { app: 'good-store-master', appVersion: app.getVersion(), createdAt: now.toISOString(), schemaVersion, files: [DB_ENTRY] },
      null,
      2
    )
    const buffer = createZip([
      { name: DB_ENTRY, data: fs.readFileSync(snapshot), modified: now },
      { name: INFO_ENTRY, data: Buffer.from(info, 'utf8'), modified: now }
    ])
    return { buffer, name: backupName(now), schemaVersion }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
}

/** Резервные копии базы на Яндекс Диске. */
export class BackupService {
  private running = false
  private connecting: YandexOAuthWindow | null = null

  constructor(
    private readonly database: Database,
    private readonly store: BackupStore
  ) {}

  info(): BackupInfo {
    return {
      settings: this.store.settings,
      state: this.store.state,
      hasToken: this.store.hasToken,
      tokenEncrypted: this.store.tokenEncrypted,
      folder: BACKUP_FOLDER.replace(/^disk:/, '')
    }
  }

  async saveSettings(input: BackupSettingsInput): Promise<BackupInfo> {
    const clientId = (typeof input.yandexClientId === 'string' ? input.yandexClientId : '').trim()
    // Пустым ID быть не может: без него не открыть страницу, где получают токен.
    if (!CLIENT_ID_PATTERN.test(clientId)) {
      throw new ValidationError('ID приложения должен состоять из 32 латинских букв и цифр')
    }
    const keepCount = Number(input.keepCount)
    if (!Number.isInteger(keepCount) || keepCount < MIN_KEEP_COUNT || keepCount > MAX_KEEP_COUNT) {
      throw new ValidationError(`Храните от ${MIN_KEEP_COUNT} до ${MAX_KEEP_COUNT} копий`)
    }
    if (input.clearToken === true) await this.store.setToken(null)
    else if (typeof input.token === 'string' && input.token.trim()) await this.store.setToken(input.token.trim())
    this.store.updateSettings({ yandexClientId: clientId, keepCount, autoDaily: input.autoDaily === true })
    return this.info()
  }

  /** Проверяет токен — переданный или, если его не передали, сохранённый. */
  async check(rawToken: unknown): Promise<YandexDiskInfo> {
    const token = (typeof rawToken === 'string' ? rawToken.trim() : '') || (await this.store.getToken())
    if (!token) throw new ValidationError('Введите токен — или сохраните его, чтобы проверять сохранённый')
    return new YandexDisk(token).info()
  }

  /**
   * Открывает окно Яндекса, где пользователь входит и разрешает доступ. Токен приложение
   * забирает из страницы подтверждения, проверяет на Диске и сохраняет — в интерфейс токен
   * не попадает. null — пользователь закрыл окно, не завершив вход.
   */
  async connect(parent: BrowserWindow, rawClientId: unknown): Promise<YandexDiskInfo | null> {
    const clientId = (typeof rawClientId === 'string' ? rawClientId : '').trim()
    if (!CLIENT_ID_PATTERN.test(clientId)) {
      throw new ValidationError('ID приложения должен состоять из 32 латинских букв и цифр')
    }
    if (this.connecting) throw new ValidationError('Окно подключения уже открыто')
    const oauth = new YandexOAuthWindow(parent, clientId)
    this.connecting = oauth
    try {
      const token = await oauth.result
      if (token === null) return null
      // Сначала проверка: токен без прав на Диск не запоминаем.
      const info = await new YandexDisk(token).info()
      await this.store.setToken(token)
      return info
    } finally {
      this.connecting = null
    }
  }

  /** Закрывает открытое окно подключения — отмена из интерфейса. */
  cancelConnect(): void {
    this.connecting?.close()
  }

  /**
   * Снимок базы → архив → загрузка → сверка контрольной суммы → уборка старых копий.
   * Флаг «уже создаётся» ставится до первого ожидания: два запроса, пришедшие одновременно
   * (например, автокопия при запуске и нажатая в тот же момент кнопка), не должны пройти оба.
   */
  async run(): Promise<BackupResult> {
    if (this.running) throw new ValidationError('Резервная копия уже создаётся')
    this.running = true
    try {
      const token = await this.store.getToken()
      if (!token) {
        throw new ValidationError('Яндекс Диск не подключён: укажите токен в настройках резервного копирования')
      }
      return await this.attempt(token)
    } finally {
      this.running = false
    }
  }

  /** Одна попытка создать копию; её неудача запоминается и показывается в окне копирования. */
  private async attempt(token: string): Promise<BackupResult> {
    const startedAt = new Date()
    try {
      const disk = new YandexDisk(token)
      const archive = await createArchive(this.database)
      const expectedMd5 = crypto.createHash('md5').update(archive.buffer).digest('hex')
      await disk.ensureFolder(BACKUP_FOLDER)
      const uploaded = await disk.upload(`${BACKUP_FOLDER}/${archive.name}`, archive.buffer)
      if (uploaded.md5 !== null && uploaded.md5.toLowerCase() !== expectedMd5) {
        throw new YandexDiskError('Копия на Диске не совпала с архивом по контрольной сумме — повторите попытку', 'api')
      }
      const removed = await this.removeOldBackups(disk)
      this.store.updateState({
        lastBackupAt: startedAt.toISOString(),
        lastBackupName: archive.name,
        lastBackupSize: archive.buffer.length,
        lastError: null,
        lastErrorAt: null
      })
      return { name: archive.name, size: archive.buffer.length, createdAt: startedAt.toISOString(), removed }
    } catch (err) {
      this.store.updateState({ lastError: errorText(err), lastErrorAt: startedAt.toISOString() })
      throw err
    }
  }

  /**
   * Копия по расписанию: null — она не нужна (выключена, Диск не подключён, копия уже создаётся
   * или последняя свежее суток).
   */
  async runIfDue(): Promise<BackupResult | null> {
    if (!this.store.settings.autoDaily || !this.store.hasToken || this.running) return null
    const last = this.store.state.lastBackupAt
    if (last && Date.now() - Date.parse(last) < DAY_MS) return null
    return this.run()
  }

  /**
   * Оставляет на Диске столько копий, сколько задано, — старые уходят в корзину Диска.
   * Уборка не должна перечёркивать загруженную копию, поэтому её неудача только попадает в журнал.
   */
  private async removeOldBackups(disk: YandexDisk): Promise<number> {
    try {
      const names = (await disk.list(BACKUP_FOLDER))
        .filter((item) => item.type === 'file' && NAME_PATTERN.test(item.name))
        .map((item) => item.name)
        // Имя начинается с даты и времени, поэтому по убыванию — это новые раньше старых.
        .sort()
        .reverse()
      const excess = names.slice(this.store.settings.keepCount)
      for (const name of excess) await disk.remove(`${BACKUP_FOLDER}/${name}`)
      return excess.length
    } catch (err) {
      console.error('[backup] старые копии не убраны:', err)
      return 0
    }
  }
}

/** Вызов пришёл именно из главного окна — и оно живо: токен и копии доступны только ему. */
function isMainWindow(event: IpcMainInvokeEvent, win: BrowserWindow | null): win is BrowserWindow {
  return win !== null && !win.isDestroyed() && event.sender === win.webContents
}

/** Обработчики резервного копирования. Ошибка уходит обратно текстом, а не роняет main-процесс. */
export function registerBackupIpc(service: BackupService, getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC.backupGetInfo, (event: IpcMainInvokeEvent): Promise<IpcResult<unknown>> =>
    guarded(event, getMainWindow(), () => service.info())
  )
  ipcMain.handle(IPC.backupSaveSettings, (event: IpcMainInvokeEvent, input: unknown): Promise<IpcResult<unknown>> =>
    guarded(event, getMainWindow(), () => service.saveSettings((input ?? {}) as BackupSettingsInput))
  )
  ipcMain.handle(IPC.backupCheckDisk, (event: IpcMainInvokeEvent, token: unknown): Promise<IpcResult<unknown>> =>
    guarded(event, getMainWindow(), () => service.check(token))
  )
  ipcMain.handle(IPC.backupConnectDisk, (event: IpcMainInvokeEvent, clientId: unknown): Promise<IpcResult<unknown>> =>
    guarded(event, getMainWindow(), (win) => service.connect(win, clientId))
  )
  ipcMain.handle(IPC.backupCancelConnect, (event: IpcMainInvokeEvent): Promise<IpcResult<unknown>> =>
    guarded(event, getMainWindow(), () => service.cancelConnect())
  )
  ipcMain.handle(IPC.backupRun, (event: IpcMainInvokeEvent): Promise<IpcResult<unknown>> =>
    guarded(event, getMainWindow(), () => service.run())
  )
  ipcMain.handle(IPC.backupAuto, (event: IpcMainInvokeEvent): Promise<IpcResult<unknown>> =>
    guarded(event, getMainWindow(), () => service.runIfDue())
  )
}

async function guarded(
  event: IpcMainInvokeEvent,
  win: BrowserWindow | null,
  run: (win: BrowserWindow) => unknown | Promise<unknown>
): Promise<IpcResult<unknown>> {
  try {
    if (!isMainWindow(event, win)) throw new Error('Резервное копирование доступно только из главного окна')
    return { ok: true, data: await run(win) }
  } catch (err) {
    if (!(err instanceof ValidationError)) console.error('[backup]', err)
    return { ok: false, error: errorText(err) }
  }
}
