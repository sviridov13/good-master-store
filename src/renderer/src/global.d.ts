import type { StoreApi } from '@shared/types'

/** API, который preload выставляет через contextBridge. */
declare global {
  interface Window {
    api: StoreApi
  }
}

export {}
