/** Доменные типы и контракт IPC. Общий код для main-процесса и renderer. */

export type OrderStatus = 'new' | 'ordered' | 'arrived' | 'done' | 'cancelled'

/** Автомобиль клиента. Идентификатор — VIN. */
export interface Car {
  vin: string
  name: string
}

/** Клиент. Идентификатор — номер телефона (нормализованный, только цифры). */
export interface ClientSummary {
  phone: string
  name: string
  orderCount: number
  /** Сколько заявок на ремонт техники оставил клиент. */
  repairCount: number
  lastOrderDate: string | null
}

export interface Client extends ClientSummary {
  cars: Car[]
  /** Сумма заказов без учёта отменённых. */
  totalSpent: number
  /** Сумма стоимости ремонта по всем заявкам клиента. */
  repairCostTotal: number
  /** Дата последней заявки на ремонт (YYYY-MM-DD) или null, если заявок нет. */
  lastRepairDate: string | null
}

/**
 * Запчасть из справочника. stockQuantity — сколько штук на складе (0 — запчасти нет на складе);
 * запчасти со склада первыми в подсказках к заказу.
 */
export interface Part {
  number: string
  name: string
  stockQuantity: number
}

/** Данные запчасти, которую ставят на склад. */
export interface PartInput {
  number: string
  name: string
  stockQuantity: number
}

export interface OrderItemInput {
  partNumber: string
  partName: string
  quantity: number
  price: number
}

export interface OrderItem extends OrderItemInput {
  id: number
}

export interface OrderInput {
  clientPhone: string
  clientName: string
  carVin: string
  carName: string
  status: OrderStatus
  /** Дата заказа в формате YYYY-MM-DD. */
  orderDate: string
  comment: string
  items: OrderItemInput[]
}

export interface Order {
  id: number
  clientPhone: string
  clientName: string
  carVin: string
  carName: string
  status: OrderStatus
  orderDate: string
  comment: string
  createdAt: string
  updatedAt: string
  items: OrderItem[]
  total: number
}

/** Краткая информация о заказе для списков. */
export interface OrderSummary {
  id: number
  clientPhone: string
  clientName: string
  carVin: string
  carName: string
  status: OrderStatus
  orderDate: string
  itemCount: number
  total: number
}

/** Статус заявки на ремонт: принята, мастер взялся за работу, работа выполнена. */
export type RepairStatus = 'new' | 'in_progress' | 'done'

/** Срочность заявки на ремонт. Чем срочнее, тем выше заявка в списке. */
export type RepairUrgency = 'low' | 'normal' | 'urgent'

/** Сортировка заявок: по срочности (внутри одной срочности — новые сверху) или по дате создания (новые сверху). */
export type RepairSort = 'urgency' | 'date'

/** Какие заявки показывать. */
export interface RepairListOptions {
  /** Только в работе: не выполненные. */
  activeOnly?: boolean
  sort?: RepairSort
  /** Сколько заявок вернуть с начала списка; без ограничения — все. */
  limit?: number
}

/** Что меняют в заявке прямо в карточке, без формы. */
export interface RepairPatch {
  status?: RepairStatus
  urgency?: RepairUrgency
}

/** Данные заявки на ремонт техники. */
export interface RepairInput {
  clientPhone: string
  clientName: string
  /** Название техники, например «снегоуборщик Honda». */
  deviceName: string
  /** Описание неисправности. */
  description: string
  /** Что было сделано — какие работы провели; пусто, пока работы не описаны. */
  workDone: string
  /** Стоимость ремонта; 0 — пока не указана. */
  cost: number
  status: RepairStatus
  urgency: RepairUrgency
}

/** Заявка на ремонт техники, привязанная к клиенту. */
export interface Repair {
  id: number
  clientPhone: string
  clientName: string
  deviceName: string
  description: string
  workDone: string
  cost: number
  status: RepairStatus
  urgency: RepairUrgency
  createdAt: string
  updatedAt: string
}

/** API, который preload выставляет в window.api. */
export interface StoreApi {
  /** Поиск клиентов по номеру телефона (подстрока) или имени. */
  searchClients(query: string): Promise<ClientSummary[]>
  /** Все клиенты — недавние сверху (по последнему заказу или заявке). */
  listClients(): Promise<ClientSummary[]>
  getClient(phone: string): Promise<Client | null>
  getCar(vin: string): Promise<Car | null>
  listOrders(phone: string): Promise<Order[]>
  /** Последние заказы. С activeOnly — только в работе: не выданные и не отменённые. */
  recentOrders(limit?: number, activeOnly?: boolean): Promise<OrderSummary[]>
  /** Заказ целиком, с составом; null, если заказа с таким номером нет. */
  getOrder(id: number): Promise<Order | null>
  /** Создаёт заказ или, если передан id, обновляет существующий. */
  saveOrder(input: OrderInput, id?: number): Promise<Order>
  setOrderStatus(id: number, status: OrderStatus): Promise<Order>
  deleteOrder(id: number): Promise<void>
  /** Поиск запчастей в справочнике по артикулу или названию: сначала товары со склада. */
  searchParts(query: string): Promise<Part[]>
  /** Все запчасти, которые есть на складе (количество больше нуля). */
  listStock(): Promise<Part[]>
  /** Ставит запчасть на склад или обновляет существующую (тогда передан её прежний артикул). */
  saveStockPart(input: PartInput, originalNumber?: string): Promise<Part>
  /** Меняет количество запчасти, которая уже стоит на складе. */
  setStockQuantity(number: string, quantity: number): Promise<Part>
  /** Убирает запчасть со склада. В истории заказов она остаётся. */
  removeStockPart(number: string): Promise<void>
  /** Заявки на ремонт техники — все или только одного клиента. С activeOnly — только в работе: не выполненные.
   *  По умолчанию срочные сверху, внутри одной срочности — новые сверху. */
  listRepairs(phone?: string, options?: RepairListOptions): Promise<Repair[]>
  /** Создаёт заявку на ремонт или, если передан id, обновляет существующую. */
  saveRepair(input: RepairInput, id?: number): Promise<Repair>
  /** Меняет статус и/или срочность заявки. */
  updateRepair(id: number, patch: RepairPatch): Promise<Repair>
  deleteRepair(id: number): Promise<void>
  /** Открывает окно печати с документом заказа. */
  printOrder(id: number): Promise<void>
  /** Открывает окно печати с документом заявки на ремонт. */
  printRepair(id: number): Promise<void>
}

/** Что печатают: заказ запчастей или заявку на ремонт. */
export type PrintableKind = 'order' | 'repair'

/** Итог отправки документа на принтер. */
export type PrintOutcome =
  | { status: 'printed' }
  | { status: 'cancelled' }
  | { status: 'failed'; error: string }

/** Итог сохранения документа в PDF. */
export type SavePdfOutcome =
  | { status: 'saved'; filePath: string }
  | { status: 'cancelled' }
  | { status: 'failed'; error: string }

/** API окна печати, который preload выставляет в window.printApi. */
export interface PrintApi {
  /** Заказ, который печатают. */
  getOrder(id: number): Promise<Order>
  /** Заявка на ремонт, которую печатают. */
  getRepair(id: number): Promise<Repair>
  /** Открывает системный диалог печати. */
  print(): Promise<PrintOutcome>
  /** Предлагает выбрать файл и сохраняет документ в PDF. */
  savePdf(): Promise<SavePdfOutcome>
  close(): void
}
