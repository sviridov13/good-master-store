import fs from 'node:fs'
import path from 'node:path'
import { safeStorage } from 'electron'
import { CLIENT_ID_PATTERN, YANDEX_CLIENT_ID } from '@shared/backup'
import type { BackupSettings, BackupState } from '@shared/types'

const DEFAULT_KEEP_COUNT = 14

interface Stored {
  settings?: Partial<BackupSettings>
  state?: Partial<BackupState>
  /** Токен Яндекс Диска в base64 — зашифрован, если система умеет его шифровать. */
  token?: string
  tokenEncrypted?: boolean
}

const isString = (value: unknown): value is string => typeof value === 'string'
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/**
 * Настройки резервного копирования и память о копиях — файл backup.json в папке данных.
 * Токен Яндекс Диска не лежит в файле открытым текстом: он зашифрован средствами системы
 * (связка ключей Windows или macOS). Если шифрование недоступно, токен хранится как есть,
 * и об этом честно сообщается интерфейсу.
 */
export class BackupStore {
  private stored: Stored = {}

  constructor(private readonly file: string) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (parsed && typeof parsed === 'object') this.stored = parsed as Stored
    } catch (err) {
      // Файла ещё нет — норма; повреждённый начинаем заново, базу это не затрагивает.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[backup] настройки не прочитаны:', err)
    }
  }

  get settings(): BackupSettings {
    const stored = this.stored.settings
    const keepCount = stored?.keepCount
    const clientId = stored?.yandexClientId
    return {
      // Встроенный ID приложения — пока пользователь не указал в окне свой.
      yandexClientId: isString(clientId) && CLIENT_ID_PATTERN.test(clientId) ? clientId : YANDEX_CLIENT_ID,
      keepCount: isNumber(keepCount) && Number.isInteger(keepCount) && keepCount > 0 ? keepCount : DEFAULT_KEEP_COUNT,
      autoDaily: stored?.autoDaily !== false
    }
  }

  get state(): BackupState {
    const stored = this.stored.state
    return {
      lastBackupAt: isString(stored?.lastBackupAt) ? stored?.lastBackupAt ?? null : null,
      lastBackupName: isString(stored?.lastBackupName) ? stored?.lastBackupName ?? null : null,
      lastBackupSize: isNumber(stored?.lastBackupSize) ? (stored?.lastBackupSize ?? null) : null,
      lastError: isString(stored?.lastError) ? stored?.lastError ?? null : null,
      lastErrorAt: isString(stored?.lastErrorAt) ? stored?.lastErrorAt ?? null : null
    }
  }

  get hasToken(): boolean {
    return isString(this.stored.token) && this.stored.token.length > 0
  }

  get tokenEncrypted(): boolean {
    return this.hasToken && this.stored.tokenEncrypted !== false
  }

  updateSettings(patch: Partial<BackupSettings>): void {
    this.stored.settings = { ...this.settings, ...patch }
    this.save()
  }

  updateState(patch: Partial<BackupState>): void {
    this.stored.state = { ...this.state, ...patch }
    this.save()
  }

  /** Запоминает токен в зашифрованном виде; null — убрать сохранённый. */
  async setToken(token: string | null): Promise<void> {
    if (token === null) {
      delete this.stored.token
      delete this.stored.tokenEncrypted
    } else if (await safeStorage.isAsyncEncryptionAvailable()) {
      this.stored.token = (await safeStorage.encryptStringAsync(token)).toString('base64')
      this.stored.tokenEncrypted = true
    } else {
      this.stored.token = Buffer.from(token, 'utf8').toString('base64')
      this.stored.tokenEncrypted = false
    }
    this.save()
  }

  /**
   * Расшифровывает токен. null — токена нет либо он не расшифровывается: например, папку данных
   * перенесли с другого компьютера или из-под другой учётной записи Windows. Во втором случае
   * токен забывается — иначе приложение будет раз за разом пробовать его прочитать.
   */
  async getToken(): Promise<string | null> {
    const raw = this.stored.token
    if (!isString(raw) || !raw) return null
    const bytes = Buffer.from(raw, 'base64')
    if (this.stored.tokenEncrypted === false) return bytes.toString('utf8')
    try {
      const decrypted = await safeStorage.decryptStringAsync(bytes)
      // Ключ в системе сменился — перешифровываем токен новым, иначе однажды он не прочитается.
      if (decrypted.shouldReEncrypt) await this.setToken(decrypted.result)
      return decrypted.result
    } catch (err) {
      console.error('[backup] токен не расшифрован — его нужно указать заново:', err)
      await this.setToken(null)
      return null
    }
  }

  private save(): void {
    const temp = `${this.file}.tmp`
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    fs.writeFileSync(temp, JSON.stringify(this.stored, null, 2), 'utf8')
    fs.renameSync(temp, this.file)
  }
}
