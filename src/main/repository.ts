import {
  isValidDate,
  isValidPhone,
  isValidVin,
  normalizePartNumber,
  normalizePhone,
  normalizeVin,
  STATUS_ORDER
} from '@shared/format'
import type {
  Car,
  Client,
  ClientSummary,
  Order,
  OrderInput,
  OrderItem,
  OrderItemInput,
  OrderStatus,
  OrderSummary,
  Part
} from '@shared/types'
import type { Database } from './db'

/** Ошибка пользовательских данных — текст показывается в интерфейсе. */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS clients (
  phone      TEXT PRIMARY KEY,
  name       TEXT NOT NULL DEFAULT '',
  name_key   TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cars (
  vin          TEXT PRIMARY KEY,
  client_phone TEXT NOT NULL REFERENCES clients(phone) ON DELETE RESTRICT,
  name         TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cars_client ON cars(client_phone);

CREATE TABLE IF NOT EXISTS parts (
  number    TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  name_key  TEXT NOT NULL DEFAULT '',
  use_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  client_phone TEXT NOT NULL REFERENCES clients(phone) ON DELETE RESTRICT,
  car_vin      TEXT NOT NULL REFERENCES cars(vin) ON DELETE RESTRICT,
  status       TEXT NOT NULL DEFAULT 'new',
  order_date   TEXT NOT NULL,
  comment      TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_client ON orders(client_phone, order_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_orders_recent ON orders(order_date DESC, id DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  part_number TEXT NOT NULL,
  part_name   TEXT NOT NULL,
  quantity    INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  price       REAL NOT NULL DEFAULT 0 CHECK (price >= 0)
);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);

PRAGMA user_version = 1;
`

interface OrderRow {
  id: number
  client_phone: string
  client_name: string | null
  car_vin: string
  car_name: string | null
  status: OrderStatus
  order_date: string
  comment: string
  created_at: string
  updated_at: string
}

interface ItemRow {
  id: number
  order_id: number
  part_number: string
  part_name: string
  quantity: number
  price: number
}

interface SummaryRow {
  id: number
  client_phone: string
  client_name: string | null
  car_vin: string
  car_name: string | null
  status: OrderStatus
  order_date: string
  item_count: number
  total: number | null
}

interface PartRow {
  number: string
  name: string
}

interface ClientSearchRow {
  phone: string
  name: string
  order_count: number
  last_order_date: string | null
}

const round2 = (value: number): number => Math.round(value * 100) / 100

const nowISO = (): string => new Date().toISOString()

function readText(value: unknown, max: number): string {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw new ValidationError('Некорректные данные заказа')
  }
  return String(value ?? '').trim().slice(0, max)
}

/** Проверяет данные, пришедшие из интерфейса, и приводит их к OrderInput. */
function validateOrderInput(input: unknown): OrderInput {
  if (!input || typeof input !== 'object') throw new ValidationError('Некорректные данные заказа')
  const raw = input as Record<string, unknown>

  const clientPhone = normalizePhone(readText(raw.clientPhone, 40))
  if (!isValidPhone(clientPhone)) throw new ValidationError('Укажите корректный номер телефона клиента')

  const carVin = normalizeVin(readText(raw.carVin, 40))
  if (!isValidVin(carVin)) throw new ValidationError('VIN должен состоять из 17 латинских букв и цифр')

  const status = raw.status as OrderStatus
  if (!STATUS_ORDER.includes(status)) throw new ValidationError('Неизвестный статус заказа')

  const orderDate = readText(raw.orderDate, 10)
  if (!isValidDate(orderDate)) throw new ValidationError('Укажите дату заказа')

  if (!Array.isArray(raw.items) || raw.items.length === 0) {
    throw new ValidationError('Добавьте хотя бы одну запчасть')
  }

  const items: OrderItemInput[] = raw.items.map((value, index) => {
    const item = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
    const label = `Позиция ${index + 1}: `

    const partNumber = normalizePartNumber(readText(item.partNumber, 100))
    if (!partNumber) throw new ValidationError(`${label}укажите артикул`)

    const partName = readText(item.partName, 200)
    if (!partName) throw new ValidationError(`${label}укажите название запчасти`)

    const quantity = Number(item.quantity)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99999) {
      throw new ValidationError(`${label}количество должно быть целым числом от 1`)
    }

    // Цена необязательна: пустое значение сохраняется как 0.
    const price = item.price === '' || item.price === null || item.price === undefined ? 0 : Number(item.price)
    if (!Number.isFinite(price) || price < 0 || price > 1e9) {
      throw new ValidationError(`${label}укажите цену неотрицательным числом`)
    }

    return { partNumber, partName, quantity, price }
  })

  return {
    clientPhone,
    clientName: readText(raw.clientName, 120),
    carVin,
    carName: readText(raw.carName, 160),
    status,
    orderDate,
    comment: readText(raw.comment, 2000),
    items
  }
}

function toOrder(row: OrderRow, items: ItemRow[]): Order {
  const orderItems: OrderItem[] = items.map((item) => ({
    id: item.id,
    partNumber: item.part_number,
    partName: item.part_name,
    quantity: item.quantity,
    price: item.price
  }))
  return {
    id: row.id,
    clientPhone: row.client_phone,
    clientName: row.client_name ?? '',
    carVin: row.car_vin,
    carName: row.car_name ?? '',
    status: row.status,
    orderDate: row.order_date,
    comment: row.comment,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: orderItems,
    total: round2(orderItems.reduce((sum, item) => sum + item.quantity * item.price, 0))
  }
}

const ORDER_SELECT = `
  SELECT o.id, o.client_phone, c.name AS client_name, o.car_vin, cars.name AS car_name,
         o.status, o.order_date, o.comment, o.created_at, o.updated_at
  FROM orders o
  JOIN clients c ON c.phone = o.client_phone
  LEFT JOIN cars ON cars.vin = o.car_vin
`

export class StoreRepository {
  constructor(private readonly db: Database) {}

  async init(): Promise<void> {
    await this.db.exec('PRAGMA foreign_keys = ON')
    await this.db.exec('PRAGMA journal_mode = WAL')
    await this.db.exec(SCHEMA)
  }

  /** Поиск по подстроке номера телефона (цифры запроса) и по подстроке имени. */
  async searchClients(rawQuery: string): Promise<ClientSummary[]> {
    const query = rawQuery.trim().slice(0, 80)
    if (!query) return []

    let digits = query.replace(/\D+/g, '')
    if (digits.startsWith('8')) digits = `7${digits.slice(1)}`
    const nameKey = /\p{L}/u.test(query) ? query.toLowerCase() : ''

    if (!digits && !nameKey) return []

    const rows = await this.db.all<ClientSearchRow>(
      `SELECT c.phone, c.name, COUNT(o.id) AS order_count, MAX(o.order_date) AS last_order_date
       FROM clients c
       LEFT JOIN orders o ON o.client_phone = c.phone
       WHERE (? <> '' AND instr(c.phone, ?) > 0)
          OR (? <> '' AND instr(c.name_key, ?) > 0)
       GROUP BY c.phone
       ORDER BY c.phone = ? DESC, order_count DESC, c.name
       LIMIT 20`,
      [digits, digits, nameKey, nameKey, digits]
    )

    return rows.map((row) => ({
      phone: row.phone,
      name: row.name,
      orderCount: row.order_count,
      lastOrderDate: row.last_order_date
    }))
  }

  async getClient(rawPhone: string): Promise<Client | null> {
    const phone = normalizePhone(rawPhone)
    if (!isValidPhone(phone)) return null

    const client = await this.db.get<{ phone: string; name: string }>(
      'SELECT phone, name FROM clients WHERE phone = ?',
      [phone]
    )
    if (!client) return null

    const cars = await this.db.all<Car>(
      'SELECT vin, name FROM cars WHERE client_phone = ? ORDER BY vin',
      [phone]
    )
    const stats = await this.db.get<{ order_count: number; total_spent: number | null; last_order_date: string | null }>(
      `SELECT COUNT(*)                              AS order_count,
              COALESCE((SELECT SUM(i.quantity * i.price)
                        FROM order_items i
                        JOIN orders o2 ON o2.id = i.order_id
                        WHERE o2.client_phone = ? AND o2.status <> 'cancelled'), 0) AS total_spent,
              MAX(order_date)                       AS last_order_date
       FROM orders
       WHERE client_phone = ?`,
      [phone, phone]
    )

    return {
      phone: client.phone,
      name: client.name,
      cars,
      orderCount: stats?.order_count ?? 0,
      totalSpent: round2(stats?.total_spent ?? 0),
      lastOrderDate: stats?.last_order_date ?? null
    }
  }

  async getCar(rawVin: string): Promise<Car | null> {
    const vin = normalizeVin(rawVin)
    if (!isValidVin(vin)) return null
    const car = await this.db.get<Car>('SELECT vin, name FROM cars WHERE vin = ?', [vin])
    return car ?? null
  }

  async listOrders(rawPhone: string): Promise<Order[]> {
    const phone = normalizePhone(rawPhone)
    if (!isValidPhone(phone)) return []

    const rows = await this.db.all<OrderRow>(`${ORDER_SELECT} WHERE o.client_phone = ? ORDER BY o.order_date DESC, o.id DESC`, [
      phone
    ])
    if (rows.length === 0) return []

    const items = await this.db.all<ItemRow>(
      `SELECT * FROM order_items WHERE order_id IN (${rows.map(() => '?').join(', ')}) ORDER BY id`,
      rows.map((row) => row.id)
    )
    const byOrder = new Map<number, ItemRow[]>()
    for (const item of items) {
      const list = byOrder.get(item.order_id)
      if (list) list.push(item)
      else byOrder.set(item.order_id, [item])
    }
    return rows.map((row) => toOrder(row, byOrder.get(row.id) ?? []))
  }

  async recentOrders(limit = 15): Promise<OrderSummary[]> {
    const rows = await this.db.all<SummaryRow>(
      `SELECT o.id, o.client_phone, c.name AS client_name, o.car_vin, cars.name AS car_name,
              o.status, o.order_date, COUNT(i.id) AS item_count, SUM(i.quantity * i.price) AS total
       FROM orders o
       JOIN clients c ON c.phone = o.client_phone
       LEFT JOIN cars ON cars.vin = o.car_vin
       LEFT JOIN order_items i ON i.order_id = o.id
       GROUP BY o.id
       ORDER BY o.order_date DESC, o.id DESC
       LIMIT ?`,
      [Math.max(1, Math.min(200, Math.floor(limit) || 15))]
    )
    return rows.map((row) => ({
      id: row.id,
      clientPhone: row.client_phone,
      clientName: row.client_name ?? '',
      carVin: row.car_vin,
      carName: row.car_name ?? '',
      status: row.status,
      orderDate: row.order_date,
      itemCount: row.item_count,
      total: round2(row.total ?? 0)
    }))
  }

  async getOrder(id: number): Promise<Order | null> {
    const row = await this.db.get<OrderRow>(`${ORDER_SELECT} WHERE o.id = ?`, [id])
    if (!row) return null
    const items = await this.db.all<ItemRow>('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', [id])
    return toOrder(row, items)
  }

  /** Создаёт (id не задан) или обновляет заказ. Клиент, автомобиль и запчасти создаются по ходу дела. */
  async saveOrder(input: unknown, id?: number): Promise<Order> {
    const order = validateOrderInput(input)
    const orderId = await this.db.transaction(async (tx) => {
      if (id !== undefined) {
        const existing = await tx.get<{ id: number }>('SELECT id FROM orders WHERE id = ?', [id])
        if (!existing) throw new ValidationError('Заказ не найден — возможно, он уже удалён')
      }

      const now = nowISO()
      const name = order.clientName
      await tx.run(
        `INSERT INTO clients (phone, name, name_key, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(phone) DO UPDATE SET
           name     = CASE WHEN excluded.name <> '' THEN excluded.name ELSE clients.name END,
           name_key = CASE WHEN excluded.name <> '' THEN excluded.name_key ELSE clients.name_key END`,
        [order.clientPhone, name, name.toLowerCase(), now]
      )

      await tx.run(
        `INSERT INTO cars (vin, client_phone, name, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(vin) DO UPDATE SET
           client_phone = excluded.client_phone,
           name         = CASE WHEN excluded.name <> '' THEN excluded.name ELSE cars.name END`,
        [order.carVin, order.clientPhone, order.carName, now]
      )

      let resultId: number
      if (id !== undefined) {
        await tx.run(
          `UPDATE orders
           SET client_phone = ?, car_vin = ?, status = ?, order_date = ?, comment = ?, updated_at = ?
           WHERE id = ?`,
          [order.clientPhone, order.carVin, order.status, order.orderDate, order.comment, now, id]
        )
        await tx.run('DELETE FROM order_items WHERE order_id = ?', [id])
        resultId = id
      } else {
        const result = await tx.run(
          `INSERT INTO orders (client_phone, car_vin, status, order_date, comment, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [order.clientPhone, order.carVin, order.status, order.orderDate, order.comment, now, now]
        )
        resultId = result.lastID
      }

      for (const item of order.items) {
        const nameKey = item.partName.toLowerCase()
        await tx.run(
          `INSERT INTO parts (number, name, name_key, use_count) VALUES (?, ?, ?, 1)
           ON CONFLICT(number) DO UPDATE SET
             name      = excluded.name,
             name_key  = excluded.name_key,
             use_count = parts.use_count + 1`,
          [item.partNumber, item.partName, nameKey]
        )
        await tx.run(
          `INSERT INTO order_items (order_id, part_number, part_name, quantity, price)
           VALUES (?, ?, ?, ?, ?)`,
          [resultId, item.partNumber, item.partName, item.quantity, item.price]
        )
      }
      return resultId
    })

    return (await this.getOrder(orderId))!
  }

  async setOrderStatus(id: number, status: OrderStatus): Promise<Order> {
    if (!STATUS_ORDER.includes(status)) throw new ValidationError('Неизвестный статус заказа')
    const result = await this.db.run('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', [
      status,
      nowISO(),
      id
    ])
    if (result.changes === 0) throw new ValidationError('Заказ не найден — возможно, он уже удалён')
    return (await this.getOrder(id))!
  }

  async deleteOrder(id: number): Promise<void> {
    await this.db.run('DELETE FROM orders WHERE id = ?', [id])
  }

  async searchParts(query: string, limit = 12): Promise<Part[]> {
    const q = normalizePartNumber(query)
    if (!q) return []

    const rows = await this.db.all<PartRow>(
      `SELECT number, name FROM parts
       WHERE instr(number, ?) > 0 OR instr(name_key, ?) > 0
       ORDER BY (number = ?) DESC, use_count DESC, number
       LIMIT ?`,
      [q, q.toLowerCase(), q, Math.max(1, Math.min(50, Math.floor(limit) || 12))]
    )
    return rows
  }
}
