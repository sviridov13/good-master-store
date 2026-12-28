/** Резервное копирование на Яндекс Диск: общие для main-процесса и интерфейса константы. */

/**
 * ClientID приложения в Яндекс OAuth, через которое «Хороший мастер» получает доступ к Диску.
 * По нему открывается страница, где пользователь под своим аккаунтом получает токен для
 * своего Диска. ClientID — не секрет; в окне копирования его можно заменить ClientID своего
 * приложения.
 */
export const YANDEX_CLIENT_ID = '6c135bb1acd3430180280cb45184f72e'

/** ClientID приложения в Яндекс OAuth — 32 шестнадцатеричные цифры. */
export const CLIENT_ID_PATTERN = /^[0-9a-f]{32}$/i

/** Страница, где Яндекс показывает токен для аккаунта и приложения с этим ClientID. */
export function yandexTokenPage(clientId: string): string {
  return `https://oauth.yandex.ru/authorize?response_type=token&client_id=${encodeURIComponent(clientId)}`
}

/** Где регистрируют своё приложение в Яндекс OAuth. */
export const YANDEX_OAUTH_NEW_APP_URL = 'https://oauth.yandex.ru/client/new/'
