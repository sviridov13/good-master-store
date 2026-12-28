import { net } from 'electron'

const API = 'https://cloud-api.yandex.net/v1'
const API_TIMEOUT_MS = 30_000
const UPLOAD_TIMEOUT_MS = 5 * 60_000
const ATTEMPTS = 3

/** Что не так с обращением к Диску — по этому интерфейс решает, чем помочь пользователю. */
export type YandexDiskProblem = 'auth' | 'forbidden' | 'no-space' | 'network' | 'server' | 'api'

export class YandexDiskError extends Error {
  constructor(
    message: string,
    readonly problem: YandexDiskProblem
  ) {
    super(message)
    this.name = 'YandexDiskError'
  }
}

/** Сведения о Диске — заодно доказательство, что токен работает. */
export interface YandexDiskInfo {
  login: string | null
  totalBytes: number
  usedBytes: number
}

/** Файл или папка на Диске. path — с приставкой «disk:/». */
export interface DiskItem {
  name: string
  path: string
  type: 'file' | 'dir'
  size: number
  md5: string | null
}

const encodePath = (remotePath: string): string => encodeURIComponent(remotePath)

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

interface ApiError {
  description?: string
  message?: string
  error?: string
}

/** Текст ошибки по статусу ответа и описанию из тела. */
function describe(status: number, description: string | null): YandexDiskError {
  const detail = description ? ` (${description})` : ''
  switch (status) {
    case 401:
      return new YandexDiskError(`Яндекс Диск не принял токен — получите новый и укажите его в настройках${detail}`, 'auth')
    case 403:
      return new YandexDiskError(
        `У токена нет нужных прав: в приложении Яндекс OAuth должны быть отмечены запись и чтение Диска${detail}`,
        'forbidden'
      )
    case 404:
      return new YandexDiskError(`На Диске нет такого файла или папки${detail}`, 'api')
    case 409:
      return new YandexDiskError(`Яндекс Диск не смог выполнить действие${detail}`, 'api')
    case 413:
      return new YandexDiskError(`Архив слишком велик для загрузки${detail}`, 'api')
    case 429:
      return new YandexDiskError(`Слишком много обращений к Яндекс Диску — повторите через минуту${detail}`, 'api')
    case 507:
      return new YandexDiskError(`На Яндекс Диске закончилось место${detail}`, 'no-space')
    default:
      return status >= 500
        ? new YandexDiskError(`Яндекс Диск отвечает ошибкой (статус ${status})${detail}`, 'server')
        : new YandexDiskError(description ? `Яндекс Диск: ${description}` : `Яндекс Диск: ошибка ${status}`, 'api')
  }
}

/**
 * Клиент REST API Яндекс Диска. Авторизация — токен OAuth в заголовке каждого запроса.
 * Обращения повторяются при обрывах связи и лимите обращений: все операции здесь можно
 * выполнять повторно (файл загружается с перезаписью, удаление уже удалённого не ошибка).
 */
export class YandexDisk {
  constructor(private readonly token: string) {}

  /** Логин и место на Диске. */
  async info(): Promise<YandexDiskInfo> {
    const body = await this.getJson<{ user_login?: string; total_space?: number; used_space?: number }>(
      '/disk?fields=user_login,total_space,used_space'
    )
    return { login: body.user_login ?? null, totalBytes: body.total_space ?? 0, usedBytes: body.used_space ?? 0 }
  }

  /** Создаёт папку; если она уже есть — ничего не делает. */
  async ensureFolder(path: string): Promise<void> {
    const response = await this.send(`${API}/disk/resources?path=${encodePath(path)}`, { method: 'PUT' }, API_TIMEOUT_MS, true)
    // 201 — создана, 409 — уже существует.
    if (response.ok || response.status === 409) {
      await response.body?.cancel().catch(() => undefined)
      return
    }
    await this.throwFor(response)
  }

  /** Сведения о файле или папке; 404 — ошибка. */
  async stat(path: string): Promise<DiskItem> {
    return this.getJson<DiskItem>(`/disk/resources?path=${encodePath(path)}&fields=path,type,size,md5`)
  }

  /** Содержимое папки — только имена, пути, типы, размеры и контрольные суммы. */
  async list(folder: string): Promise<DiskItem[]> {
    const body = await this.getJson<{ _embedded?: { items?: DiskItem[] } }>(
      `/disk/resources?path=${encodePath(folder)}&limit=1000&fields=_embedded.items.name,_embedded.items.path,_embedded.items.type,_embedded.items.size,_embedded.items.md5,_embedded.total`
    )
    return body._embedded?.items ?? []
  }

  /**
   * Загружает файл с перезаписью и ждёт, пока Диск посчитает его контрольную сумму, —
   * по ней вызывающий сверяет, что на Диске лежит ровно то, что отправили.
   */
  async upload(path: string, data: Buffer): Promise<DiskItem> {
    const ticket = await this.getJson<{ href: string; method: string }>(
      `/disk/resources/upload?path=${encodePath(path)}&overwrite=true`
    )
    // Адрес загрузки уже подписан — токен ему не нужен и туда не уходит.
    const response = await this.send(
      ticket.href,
      { method: ticket.method || 'PUT', headers: { 'Content-Type': 'application/zip' }, body: data },
      UPLOAD_TIMEOUT_MS,
      false
    )
    if (!response.ok) await this.throwFor(response)
    else await response.body?.cancel().catch(() => undefined)

    // Сумма появляется не сразу после загрузки.
    let item = await this.stat(path)
    for (let attempt = 0; attempt < 10 && item.md5 === null; attempt++) {
      await delay(1000)
      item = await this.stat(path)
    }
    return item
  }

  /** Удаляет файл или папку в корзину Диска. */
  async remove(path: string): Promise<void> {
    const response = await this.send(
      `${API}/disk/resources?path=${encodePath(path)}&permanently=false`,
      { method: 'DELETE' },
      API_TIMEOUT_MS,
      true
    )
    // 202 — удаление принято, 204 — удалено; 404 — уже удалено.
    if (response.ok || response.status === 404) {
      await response.body?.cancel().catch(() => undefined)
      return
    }
    await this.throwFor(response)
  }

  private async getJson<T>(pathname: string, init: RequestInit = {}): Promise<T> {
    const response = await this.send(`${API}${pathname}`, init, API_TIMEOUT_MS, true)
    if (!response.ok) await this.throwFor(response)
    return (await response.json()) as T
  }

  /** Читает ошибку из ответа и бросает её с понятным текстом. */
  private async throwFor(response: Response): Promise<never> {
    const body = (await response.json().catch(() => null)) as ApiError | null
    throw describe(response.status, body?.description ?? body?.message ?? body?.error ?? null)
  }

  /** Запрос с повторами: обрыв связи и лимит обращений не считаются окончательной неудачей. */
  private async send(url: string, init: RequestInit, timeoutMs: number, authenticated: boolean): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await net.fetch(url, {
          ...init,
          headers: {
            Accept: 'application/json',
            ...(authenticated ? { Authorization: `OAuth ${this.token}` } : {}),
            ...init.headers
          },
          signal: AbortSignal.timeout(timeoutMs)
        })
        if (response.status !== 429 || attempt >= ATTEMPTS) return response
        await response.body?.cancel().catch(() => undefined)
        // Яндекс называет паузу в Retry-After (секунды); если её нет — ждём всё дольше.
        const retryAfter = Number(response.headers.get('retry-after'))
        const pause = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 60_000) : 5000 * attempt
        await delay(pause)
      } catch (err) {
        if (attempt >= ATTEMPTS) throw new YandexDiskError(`Нет связи с Яндекс Диском (${networkReason(err)})`, 'network')
        await delay(1500 * attempt)
      }
    }
  }
}

/** Чем именно не состоялось соединение — код ошибки сети или «не ответил вовремя». */
function networkReason(err: unknown): string {
  if (err instanceof Error && err.name === 'AbortError') return 'Диск не ответил вовремя'
  const cause = (err as { cause?: { code?: string; message?: string } } | null)?.cause
  return cause?.code ?? cause?.message ?? errorText(err)
}
