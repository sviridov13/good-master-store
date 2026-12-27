import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc'
import type { IpcResult } from '@shared/ipc'
import type { PrintApi } from '@shared/types'

// Копия вспомогательной функции из index.ts: у preload-скриптов не должно быть общих модулей,
// иначе сборщик вынесет их в отдельный файл, который не загрузится в песочнице Electron.
function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args).then((result: IpcResult<T>) => {
    if (result.ok) return result.data
    throw new Error(result.error)
  })
}

// Окну печати нужны только его документ и действия с ним — остальной API приложения сюда не попадает.
const api: PrintApi = {
  getOrder: (id) => invoke(IPC.printGetOrder, id),
  getRepair: (id) => invoke(IPC.printGetRepair, id),
  print: () => invoke(IPC.printPrint),
  savePdf: () => invoke(IPC.printSavePdf),
  close: () => ipcRenderer.send(IPC.printClose)
}

contextBridge.exposeInMainWorld('printApi', api)
