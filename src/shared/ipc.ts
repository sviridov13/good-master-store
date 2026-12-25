/** Имена IPC-каналов. Общие для main-процесса и preload, чтобы они не разошлись. */
export const IPC = {
  searchClients: 'clients:search',
  getClient: 'clients:get',
  getCar: 'cars:get',
  listOrders: 'orders:list',
  recentOrders: 'orders:recent',
  saveOrder: 'orders:save',
  setOrderStatus: 'orders:setStatus',
  deleteOrder: 'orders:delete',
  searchParts: 'parts:search'
} as const

/** Форма ответа main-процесса: либо данные, либо текст ошибки для интерфейса. */
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string }
