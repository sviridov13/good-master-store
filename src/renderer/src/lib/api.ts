import type { StoreApi } from '@shared/types'

export const api: StoreApi = window.api

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
