import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc'
import type { IpcResult } from '@shared/ipc'
import type { StoreApi } from '@shared/types'

function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args).then((result: IpcResult<T>) => {
    if (result.ok) return result.data
    throw new Error(result.error)
  })
}

const api: StoreApi = {
  searchClients: (query) => invoke(IPC.searchClients, query),
  getClient: (phone) => invoke(IPC.getClient, phone),
  getCar: (vin) => invoke(IPC.getCar, vin),
  listOrders: (phone) => invoke(IPC.listOrders, phone),
  recentOrders: (limit) => invoke(IPC.recentOrders, limit),
  saveOrder: (input, id) => invoke(IPC.saveOrder, input, id),
  setOrderStatus: (id, status) => invoke(IPC.setOrderStatus, id, status),
  deleteOrder: (id) => invoke(IPC.deleteOrder, id),
  searchParts: (query) => invoke(IPC.searchParts, query)
}

contextBridge.exposeInMainWorld('api', api)
