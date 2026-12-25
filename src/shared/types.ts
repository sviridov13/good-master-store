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

/** Запчасть из справочника. */
export interface Part {
  number: string
  name: string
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
  /** Поиск запчастей в справочнике по артикулу или названию. */
  searchParts(query: string): Promise<Part[]>
}
