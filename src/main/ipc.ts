import { ipcMain } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import { IPC } from '@shared/ipc'
import type { IpcResult } from '@shared/ipc'
import type { OrderStatus, RepairListOptions, RepairPatch } from '@shared/types'
import { ValidationError, type StoreRepository } from './repository'

/** Регистрирует обработчики вызовов из интерфейса. Ошибки уходят обратно текстом, а не падают в main. */
function handle(channel: string, handler: (...args: never[]) => unknown): void {
  ipcMain.handle(channel, async (_event: IpcMainInvokeEvent, ...args: unknown[]): Promise<IpcResult<unknown>> => {
    try {
      return { ok: true, data: await handler(...(args as never[])) }
    } catch (err) {
      console.error(`[ipc] ${channel}:`, err)
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}

const readString = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Положительное целое — номер заказа, заявки. what — «заказа», «заявки» — для текста ошибки. */
export function readId(value: unknown, what = 'заказа'): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new ValidationError(`Некорректный номер ${what}`)
  return id
}

export function registerIpc(repo: StoreRepository): void {
  handle(IPC.searchClients, (query: unknown) => repo.searchClients(readString(query)))
  handle(IPC.listClients, () => repo.listClients())
  handle(IPC.getClient, (phone: unknown) => repo.getClient(readString(phone)))
  handle(IPC.getCar, (vin: unknown) => repo.getCar(readString(vin)))
  handle(IPC.listOrders, (phone: unknown) => repo.listOrders(readString(phone)))
  handle(IPC.recentOrders, (limit: unknown, activeOnly: unknown) =>
    repo.recentOrders(Number(limit) || 15, activeOnly === true)
  )
  handle(IPC.getOrder, (id: unknown) => repo.getOrder(readId(id)))
  handle(IPC.saveOrder, (input: unknown, id: unknown) =>
    repo.saveOrder(input, id === undefined || id === null ? undefined : readId(id))
  )
  handle(IPC.setOrderStatus, (id: unknown, status: unknown) =>
    repo.setOrderStatus(readId(id), status as OrderStatus)
  )
  handle(IPC.deleteOrder, (id: unknown) => repo.deleteOrder(readId(id)))
  handle(IPC.searchParts, (query: unknown) => repo.searchParts(readString(query)))
  handle(IPC.listStock, () => repo.listStock())
  handle(IPC.saveStockPart, (input: unknown, originalNumber: unknown) =>
    repo.saveStockPart(input, readString(originalNumber) || undefined)
  )
  handle(IPC.removeStockPart, (number: unknown) => repo.removeStockPart(readString(number)))
  handle(IPC.setStockQuantity, (number: unknown, quantity: unknown) => repo.setStockQuantity(number, quantity))
  // Параметры списка и правки приходят из интерфейса: значения проверяет слой данных.
  handle(IPC.listRepairs, (phone: unknown, options: unknown) =>
    repo.listRepairs(readString(phone) || undefined, (options ?? {}) as RepairListOptions)
  )
  handle(IPC.saveRepair, (input: unknown, id: unknown) =>
    repo.saveRepair(input, id === undefined || id === null ? undefined : readId(id, 'заявки'))
  )
  handle(IPC.updateRepair, (id: unknown, patch: unknown) =>
    repo.updateRepair(readId(id, 'заявки'), (patch ?? {}) as RepairPatch)
  )
  handle(IPC.deleteRepair, (id: unknown) => repo.deleteRepair(readId(id, 'заявки')))
}
