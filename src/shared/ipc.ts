/** Имена IPC-каналов. Общие для main-процесса и preload, чтобы они не разошлись. */
export const IPC = {
  searchClients: 'clients:search',
  listClients: 'clients:list',
  getClient: 'clients:get',
  getCar: 'cars:get',
  listOrders: 'orders:list',
  recentOrders: 'orders:recent',
  getOrder: 'orders:get',
  saveOrder: 'orders:save',
  setOrderStatus: 'orders:setStatus',
  deleteOrder: 'orders:delete',
  searchParts: 'parts:search',
  listStock: 'stock:list',
  saveStockPart: 'stock:save',
  setStockQuantity: 'stock:setQuantity',
  removeStockPart: 'stock:remove',
  listRepairs: 'repairs:list',
  saveRepair: 'repairs:save',
  updateRepair: 'repairs:update',
  deleteRepair: 'repairs:delete',
  printOrder: 'orders:print',
  printRepair: 'repairs:print',
  printGetOrder: 'print:getOrder',
  printGetRepair: 'print:getRepair',
  printPrint: 'print:print',
  printSavePdf: 'print:savePdf',
  printClose: 'print:close',
  backupGetInfo: 'backup:getInfo',
  backupSaveSettings: 'backup:saveSettings',
  backupCheckDisk: 'backup:checkDisk',
  backupConnectDisk: 'backup:connectDisk',
  backupCancelConnect: 'backup:cancelConnect',
  backupRun: 'backup:run',
  backupAuto: 'backup:auto'
} as const

/** Форма ответа main-процесса: либо данные, либо текст ошибки для интерфейса. */
export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: string }
