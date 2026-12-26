import type { PrintApi, StoreApi } from '@shared/types'

/** API, который preload выставляет через contextBridge. */
declare global {
  interface Window {
    api: StoreApi
    /** Есть только у окна печати. */
    printApi?: PrintApi
  }
}

export {}
