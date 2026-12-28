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
  listClients: () => invoke(IPC.listClients),
  getClient: (phone) => invoke(IPC.getClient, phone),
  getCar: (vin) => invoke(IPC.getCar, vin),
  listOrders: (phone) => invoke(IPC.listOrders, phone),
  recentOrders: (limit, activeOnly) => invoke(IPC.recentOrders, limit, activeOnly),
  getOrder: (id) => invoke(IPC.getOrder, id),
  saveOrder: (input, id) => invoke(IPC.saveOrder, input, id),
  setOrderStatus: (id, status) => invoke(IPC.setOrderStatus, id, status),
  deleteOrder: (id) => invoke(IPC.deleteOrder, id),
  searchParts: (query) => invoke(IPC.searchParts, query),
  listStock: () => invoke(IPC.listStock),
  saveStockPart: (input, originalNumber) => invoke(IPC.saveStockPart, input, originalNumber),
  setStockQuantity: (number, quantity) => invoke(IPC.setStockQuantity, number, quantity),
  removeStockPart: (number) => invoke(IPC.removeStockPart, number),
  listRepairs: (phone, options) => invoke(IPC.listRepairs, phone, options),
  saveRepair: (input, id) => invoke(IPC.saveRepair, input, id),
  updateRepair: (id, patch) => invoke(IPC.updateRepair, id, patch),
  deleteRepair: (id) => invoke(IPC.deleteRepair, id),
  printOrder: (id) => invoke(IPC.printOrder, id),
  printRepair: (id) => invoke(IPC.printRepair, id),
  getBackupInfo: () => invoke(IPC.backupGetInfo),
  saveBackupSettings: (input) => invoke(IPC.backupSaveSettings, input),
  checkYandexDisk: (token) => invoke(IPC.backupCheckDisk, token),
  connectYandexDisk: (clientId) => invoke(IPC.backupConnectDisk, clientId),
  cancelYandexConnect: () => invoke(IPC.backupCancelConnect),
  runBackup: () => invoke(IPC.backupRun),
  runAutoBackup: () => invoke(IPC.backupAuto)
}

contextBridge.exposeInMainWorld('api', api)
