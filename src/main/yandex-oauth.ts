import { BrowserWindow, shell } from 'electron'
import type { Session } from 'electron'
import { yandexTokenPage } from '@shared/backup'
import { ValidationError } from './repository'

/**
 * Cookie окна Яндекса хранятся отдельно от окна приложения; вход в Яндекс в них остаётся,
 * чтобы подключать Диск заново без пароля.
 */
const PARTITION = 'persist:yandex-oauth'
/** Страница, на которую Яндекс возвращает токен — в адресе после «#». */
const RESULT_ORIGIN = 'https://oauth.yandex.ru'
const RESULT_PATH = '/verification_code'
const WINDOW_WIDTH = 560
const WINDOW_HEIGHT = 760
const TITLE = 'Подключение Яндекс Диска'
/** Домены Яндекса, по которым идёт вход; любые другие ссылки уходят в системный браузер. */
const YANDEX_HOST = /(^|\.)(yandex\.(ru|com|net|by|kz|uz)|ya\.ru)$/i
/** Код ERR_ABORTED: навигацию отменило само приложение, это не ошибка сети. */
const ERR_ABORTED = -3

const isYandexUrl = (url: string): boolean => {
  try {
    const { protocol, hostname } = new URL(url)
    return protocol === 'https:' && YANDEX_HOST.test(hostname)
  } catch {
    return false
  }
}

const isWebUrl = (url: string): boolean => /^https?:\/\//i.test(url)

/** Токен или ошибка из адреса страницы подтверждения; null — адрес ещё не тот. */
function resultFrom(url: string): { token: string } | { error: string } | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.origin !== RESULT_ORIGIN || parsed.pathname !== RESULT_PATH) return null
  const params = new URLSearchParams(parsed.hash.replace(/^#/, ''))
  const token = params.get('access_token')
  if (token) return { token }
  const error = params.get('error')
  return error ? { error } : null
}

const errorText = (code: string): string => {
  if (code === 'access_denied' || code === 'access_denied_invalid_scope') {
    return 'Доступ к Яндекс Диску не разрешён — без него копии создавать нельзя'
  }
  return `Яндекс не выдал токен (${code}). Подключите Диск заново или вставьте токен вручную`
}

/** Страница Яндекса чужая: устройства, камера, уведомления и прочие разрешения ей не нужны. */
function denyPermissions(ses: Session): void {
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
}

/**
 * Окно, в котором пользователь входит в Яндекс и разрешает доступ к Диску. Токен Яндекс
 * возвращает в адресе страницы подтверждения — приложение снимает его само, копировать
 * ничего не нужно. У окна нет моста к приложению: страница Яндекса не может ничего вызвать.
 */
export class YandexOAuthWindow {
  private readonly win: BrowserWindow
  private settled = false

  /** Токен, когда вход завершён; null — пользователь закрыл окно, не завершив вход. */
  readonly result: Promise<string | null>

  constructor(parent: BrowserWindow, clientId: string) {
    const [parentWidth, parentHeight] = parent.getSize()
    const [parentX, parentY] = parent.getPosition()
    const width = Math.min(WINDOW_WIDTH, parentWidth - 24)
    const height = Math.min(WINDOW_HEIGHT, parentHeight - 24)
    const win = new BrowserWindow({
      width,
      height,
      x: parentX + Math.round((parentWidth - width) / 2),
      y: parentY + Math.round((parentHeight - height) / 2),
      parent,
      // Не модальное: держится поверх главного окна, но не закрывает окно копирования — в нём остаётся кнопка «Отмена».
      modal: false,
      show: false,
      title: TITLE,
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: {
        partition: PARTITION,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        safeDialogs: true
      }
    })
    this.win = win
    denyPermissions(win.webContents.session)
    win.once('ready-to-show', () => win.show())
    // Яндекс называет окно своим именем; для окна подключения оставляем своё название.
    win.on('page-title-updated', (event) => event.preventDefault())

    let resolveResult!: (token: string | null) => void
    let rejectResult!: (err: Error) => void
    this.result = new Promise<string | null>((resolve, reject) => {
      resolveResult = resolve
      rejectResult = reject
    })

    const settle = (outcome: { token: string } | { error: Error } | null): void => {
      if (this.settled) return
      this.settled = true
      if (outcome === null) resolveResult(null)
      else if ('token' in outcome) resolveResult(outcome.token)
      else rejectResult(outcome.error)
      this.close()
    }

    const contents = win.webContents
    const check = (url: string): void => {
      const found = resultFrom(url)
      if (found) settle('token' in found ? found : { error: new ValidationError(errorText(found.error)) })
    }
    contents.on('did-navigate', (_event, url) => check(url))
    contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame) check(url)
    })
    // По ссылкам ходить можно только по Яндексу; прочие открываются в браузере.
    contents.on('will-navigate', (event, url) => {
      if (isYandexUrl(url)) return
      event.preventDefault()
      if (isWebUrl(url)) void shell.openExternal(url)
    })
    contents.on('will-redirect', (event, url) => {
      if (!isYandexUrl(url)) event.preventDefault()
    })
    contents.setWindowOpenHandler(({ url }) => {
      if (isWebUrl(url)) void shell.openExternal(url)
      return { action: 'deny' }
    })
    contents.on('did-fail-load', (event, code, _description, _url, isMainFrame) => {
      if (!isMainFrame || code === ERR_ABORTED) return
      event.preventDefault()
      settle({ error: new ValidationError('Не удалось открыть страницу Яндекса — проверьте подключение к интернету') })
    })
    win.on('closed', () => settle(null))

    // Ошибку загрузки покажет did-fail-load.
    void win.loadURL(yandexTokenPage(clientId)).catch(() => undefined)
  }

  /**
   * Закрывает окно. Перед закрытием чистим историю: адрес страницы подтверждения содержит токен.
   * Если окно закрыл сам пользователь, токена на странице нет — иначе он был бы уже снят.
   */
  close(): void {
    if (this.win.isDestroyed()) return
    if (!this.win.webContents.isDestroyed()) this.win.webContents.clearHistory()
    this.win.close()
  }
}
