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
  lastOrderDate: string | null
}

export interface Client extends ClientSummary {
  cars: Car[]
  /** Сумма заказов без учёта отменённых. */
  totalSpent: number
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

/** API, который preload выставляет в window.api. */
export interface StoreApi {
  /** Поиск клиентов по номеру телефона (подстрока) или имени. */
  searchClients(query: string): Promise<ClientSummary[]>
  getClient(phone: string): Promise<Client | null>
  getCar(vin: string): Promise<Car | null>
  listOrders(phone: string): Promise<Order[]>
  recentOrders(limit?: number): Promise<OrderSummary[]>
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
  /** Открывает окно печати с документом заказа. */
  printOrder(id: number): Promise<void>
}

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
  /** Открывает системный диалог печати. */
  print(): Promise<PrintOutcome>
  /** Предлагает выбрать файл и сохраняет документ в PDF. */
  savePdf(): Promise<SavePdfOutcome>
  close(): void
}
