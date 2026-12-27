import {
  isValidDate,
  isValidPhone,
  isValidStockQuantity,
  isValidVin,
  normalizePartNumber,
  normalizePhone,
  normalizeVin,
  REPAIR_STATUS_ORDER,
  REPAIR_URGENCY_ORDER,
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
  Part,
  PartInput,
  Repair,
  RepairInput,
  RepairListOptions,
  RepairPatch,
  RepairStatus,
  RepairUrgency
} from '@shared/types'
import type { Database, RawQueries } from './db'

/** Ошибка пользовательских данных — текст показывается в интерфейсе. */
export class ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

/**
 * Миграции схемы по порядку. Номер последней выполненной хранится в PRAGMA user_version:
 * новая версия приложения догоняет базу, созданную старой, не трогая данные.
 */
const MIGRATIONS: readonly string[] = [
  // 1 — первая схема.
  `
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
`,

  // 2 — склад: у запчасти справочника появился признак наличия.
  `
ALTER TABLE parts ADD COLUMN in_stock INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_parts_stock ON parts(in_stock);
`,

  // 3 — склад: вместо признака наличия у запчасти стало количество. Прежним позициям склада ставится 1:
  // они точно были в наличии, а точное число пользователь поправит.
  `
DROP INDEX IF EXISTS idx_parts_stock;
ALTER TABLE parts ADD COLUMN stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0);
UPDATE parts SET stock_qty = 1 WHERE in_stock = 1;
ALTER TABLE parts DROP COLUMN in_stock;
`,

  // 4 — заявки на ремонт техники: техника, неисправность и стоимость, привязаны к клиенту.
  `
CREATE TABLE repairs (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  client_phone TEXT NOT NULL REFERENCES clients(phone) ON DELETE RESTRICT,
  device_name  TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  cost         REAL NOT NULL DEFAULT 0 CHECK (cost >= 0),
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX idx_repairs_recent ON repairs(created_at DESC, id DESC);
CREATE INDEX idx_repairs_client ON repairs(client_phone);
`,

  // 5 — заявки на ремонт: статус и срочность. Прежние заявки считаются новыми со средней срочностью.
  `
ALTER TABLE repairs ADD COLUMN status  TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'done'));
ALTER TABLE repairs ADD COLUMN urgency TEXT NOT NULL DEFAULT 'normal' CHECK (urgency IN ('low', 'normal', 'urgent'));
`,

  // 6 — заявки на ремонт: описание выполненных работ. У прежних заявок оно пустое.
  `
ALTER TABLE repairs ADD COLUMN work_done TEXT NOT NULL DEFAULT '';
`
]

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

interface RepairRow {
  id: number
  client_phone: string
  client_name: string | null
  device_name: string
  description: string
  work_done: string
  cost: number
  status: RepairStatus
  urgency: RepairUrgency
  created_at: string
  updated_at: string
}

interface PartRow {
  number: string
  name: string
  stock_qty: number
}

interface ClientSearchRow {
  phone: string
  name: string
  order_count: number
  repair_count: number
  last_order_date: string | null
}

const toClientSummary = (row: ClientSearchRow): ClientSummary => ({
  phone: row.phone,
  name: row.name,
  orderCount: row.order_count,
  repairCount: row.repair_count,
  lastOrderDate: row.last_order_date
})

const round2 = (value: number): number => Math.round(value * 100) / 100

const nowISO = (): string => new Date().toISOString()

function readText(value: unknown, max: number, what = 'заказа'): string {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw new ValidationError(`Некорректные данные ${what}`)
  }
  return String(value ?? '').trim().slice(0, max)
}

const toPart = (row: PartRow): Part => ({ number: row.number, name: row.name, stockQuantity: row.stock_qty })

const toRepair = (row: RepairRow): Repair => ({
  id: row.id,
  clientPhone: row.client_phone,
  clientName: row.client_name ?? '',
  deviceName: row.device_name,
  description: row.description,
  workDone: row.work_done,
  cost: row.cost,
  status: row.status,
  urgency: row.urgency,
  createdAt: row.created_at,
  updatedAt: row.updated_at
})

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

/** Проверяет данные запчасти, которую ставят на склад. */
function validatePartInput(input: unknown): PartInput {
  if (!input || typeof input !== 'object') throw new ValidationError('Некорректные данные запчасти')
  const raw = input as Record<string, unknown>

  const number = normalizePartNumber(readText(raw.number, 100, 'запчасти'))
  if (!number) throw new ValidationError('Укажите артикул')

  const name = readText(raw.name, 200, 'запчасти')
  if (!name) throw new ValidationError('Укажите название запчасти')

  if (!isValidStockQuantity(raw.stockQuantity)) throw new ValidationError('Количество — целое число от 1')

  return { number, name, stockQuantity: raw.stockQuantity }
}

/** Проверяет данные заявки на ремонт и приводит их к RepairInput. */
function validateRepairInput(input: unknown): RepairInput {
  if (!input || typeof input !== 'object') throw new ValidationError('Некорректные данные заявки')
  const raw = input as Record<string, unknown>

  const clientPhone = normalizePhone(readText(raw.clientPhone, 40))
  if (!isValidPhone(clientPhone)) throw new ValidationError('Укажите корректный номер телефона клиента')

  const deviceName = readText(raw.deviceName, 160)
  if (!deviceName) throw new ValidationError('Укажите название техники')

  const description = readText(raw.description, 2000)
  if (!description) throw new ValidationError('Опишите неисправность')

  // Что было сделано, — необязательное поле: его заполняют по завершении работы.
  const workDone = readText(raw.workDone, 4000, 'заявки')

  // Стоимость необязательна: пустое значение сохраняется как 0.
  const cost = raw.cost === '' || raw.cost === null || raw.cost === undefined ? 0 : Number(raw.cost)
  if (!Number.isFinite(cost) || cost < 0 || cost > 1e9) {
    throw new ValidationError('Стоимость ремонта должна быть неотрицательным числом')
  }

  const status = raw.status as RepairStatus
  if (!REPAIR_STATUS_ORDER.includes(status)) throw new ValidationError('Неизвестный статус заявки')

  const urgency = raw.urgency as RepairUrgency
  if (!REPAIR_URGENCY_ORDER.includes(urgency)) throw new ValidationError('Неизвестная срочность заявки')

  return {
    clientPhone,
    clientName: readText(raw.clientName, 120),
    deviceName,
    description,
    workDone,
    cost: round2(cost),
    status,
    urgency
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

const REPAIR_SELECT = `
  SELECT r.id, r.client_phone, c.name AS client_name, r.device_name, r.description, r.work_done, r.cost,
         r.status, r.urgency, r.created_at, r.updated_at
  FROM repairs r
  JOIN clients c ON c.phone = r.client_phone
`

/** Место срочности в сортировке: очень срочные — первыми. */
const REPAIR_URGENCY_RANK = "CASE r.urgency WHEN 'urgent' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END"

/** Создаёт клиента, а если он уже есть — обновляет его имя (когда новое имя не пустое). Внутри транзакции. */
async function upsertClient(tx: RawQueries, phone: string, name: string, now: string): Promise<void> {
  await tx.run(
    `INSERT INTO clients (phone, name, name_key, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(phone) DO UPDATE SET
       name     = CASE WHEN excluded.name <> '' THEN excluded.name ELSE clients.name END,
       name_key = CASE WHEN excluded.name <> '' THEN excluded.name_key ELSE clients.name_key END`,
    [phone, name, name.toLowerCase(), now]
  )
}

export class StoreRepository {
  constructor(private readonly db: Database) {}

  async init(): Promise<void> {
    await this.db.exec('PRAGMA foreign_keys = ON')
    await this.db.exec('PRAGMA journal_mode = WAL')
    await this.migrate()
  }

  /** Доводит схему базы до текущей версии. Каждая миграция выполняется целиком или не выполняется вовсе. */
  private async migrate(): Promise<void> {
    const row = await this.db.get<{ user_version: number }>('PRAGMA user_version')
    const current = row?.user_version ?? 0
    if (current > MIGRATIONS.length) {
      throw new Error(
        `База данных создана более новой версией приложения (схема ${current}, а эта версия знает схему ${MIGRATIONS.length}). Обновите приложение.`
      )
    }
    for (let version = current; version < MIGRATIONS.length; version++) {
      const sql = MIGRATIONS[version]
      await this.db.transaction(async (tx) => {
        await tx.exec(sql)
        await tx.exec(`PRAGMA user_version = ${version + 1}`)
      })
    }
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
      `SELECT c.phone, c.name, COUNT(o.id) AS order_count, MAX(o.order_date) AS last_order_date,
              (SELECT COUNT(*) FROM repairs r WHERE r.client_phone = c.phone) AS repair_count
       FROM clients c
       LEFT JOIN orders o ON o.client_phone = c.phone
       WHERE (? <> '' AND instr(c.phone, ?) > 0)
          OR (? <> '' AND instr(c.name_key, ?) > 0)
       GROUP BY c.phone
       ORDER BY c.phone = ? DESC, order_count DESC, c.name
       LIMIT 20`,
      [digits, digits, nameKey, nameKey, digits]
    )

    return rows.map(toClientSummary)
  }

  /**
   * Все клиенты. Недавние сверху — по дате последнего заказа или заявки (заявка считается по местному времени);
   * у кого не осталось ни заказов, ни заявок, дата пустая — они уходят в конец, там порядок по имени.
   */
  async listClients(): Promise<ClientSummary[]> {
    // Пустые даты заменяем пустой строкой: скалярный MAX в SQLite от любого NULL-аргумента возвращает NULL.
    const rows = await this.db.all<ClientSearchRow>(
      `SELECT c.phone, c.name,
              (SELECT COUNT(*) FROM orders o WHERE o.client_phone = c.phone)          AS order_count,
              (SELECT COUNT(*) FROM repairs r WHERE r.client_phone = c.phone)         AS repair_count,
              (SELECT MAX(o.order_date) FROM orders o WHERE o.client_phone = c.phone) AS last_order_date,
              MAX(COALESCE((SELECT MAX(o.order_date) FROM orders o WHERE o.client_phone = c.phone), ''),
                  COALESCE((SELECT MAX(date(r.created_at, 'localtime')) FROM repairs r WHERE r.client_phone = c.phone), ''))
                AS last_activity
       FROM clients c
       ORDER BY last_activity DESC, c.name`
    )
    return rows.map(toClientSummary)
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
    const stats = await this.db.get<{
      order_count: number
      repair_count: number
      total_spent: number | null
      last_order_date: string | null
      repair_cost_total: number | null
      last_repair_date: string | null
    }>(
      `SELECT COUNT(*)                              AS order_count,
              (SELECT COUNT(*) FROM repairs r WHERE r.client_phone = ?) AS repair_count,
              COALESCE((SELECT SUM(i.quantity * i.price)
                        FROM order_items i
                        JOIN orders o2 ON o2.id = i.order_id
                        WHERE o2.client_phone = ? AND o2.status <> 'cancelled'), 0) AS total_spent,
              MAX(order_date)                       AS last_order_date,
              COALESCE((SELECT SUM(r.cost) FROM repairs r WHERE r.client_phone = ?), 0) AS repair_cost_total,
              (SELECT MAX(date(r.created_at, 'localtime')) FROM repairs r WHERE r.client_phone = ?)
                AS last_repair_date
       FROM orders
       WHERE client_phone = ?`,
      [phone, phone, phone, phone, phone]
    )

    return {
      phone: client.phone,
      name: client.name,
      cars,
      orderCount: stats?.order_count ?? 0,
      repairCount: stats?.repair_count ?? 0,
      totalSpent: round2(stats?.total_spent ?? 0),
      lastOrderDate: stats?.last_order_date ?? null,
      repairCostTotal: round2(stats?.repair_cost_total ?? 0),
      lastRepairDate: stats?.last_repair_date ?? null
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

  /** Последние заказы. С activeOnly — только в работе: не выданные и не отменённые. */
  async recentOrders(limit = 15, activeOnly = false): Promise<OrderSummary[]> {
    const rows = await this.db.all<SummaryRow>(
      `SELECT o.id, o.client_phone, c.name AS client_name, o.car_vin, cars.name AS car_name,
              o.status, o.order_date, COUNT(i.id) AS item_count, SUM(i.quantity * i.price) AS total
       FROM orders o
       JOIN clients c ON c.phone = o.client_phone
       LEFT JOIN cars ON cars.vin = o.car_vin
       LEFT JOIN order_items i ON i.order_id = o.id
       ${activeOnly ? "WHERE o.status NOT IN ('done', 'cancelled')" : ''}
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
      await upsertClient(tx, order.clientPhone, order.clientName, now)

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

  /** Подсказки к заказу: точное совпадение артикула, затем товары со склада, затем остальные из справочника. */
  async searchParts(query: string, limit = 12): Promise<Part[]> {
    const q = normalizePartNumber(query)
    if (!q) return []

    // Запчасть попадает в подсказки, только если она на складе или её хотя бы раз заказывали.
    const rows = await this.db.all<PartRow>(
      `SELECT number, name, stock_qty FROM parts
       WHERE (stock_qty > 0 OR use_count > 0)
         AND (instr(number, ?) > 0 OR instr(name_key, ?) > 0)
       ORDER BY (number = ?) DESC, stock_qty > 0 DESC, use_count DESC, number
       LIMIT ?`,
      [q, q.toLowerCase(), q, Math.max(1, Math.min(50, Math.floor(limit) || 12))]
    )
    return rows.map(toPart)
  }

  /** Всё, что есть на складе. */
  async listStock(): Promise<Part[]> {
    const rows = await this.db.all<PartRow>(
      'SELECT number, name, stock_qty FROM parts WHERE stock_qty > 0 ORDER BY number'
    )
    return rows.map(toPart)
  }

  /** Ставит запчасть на склад (или обновляет её). Если артикул изменили, передан прежний в originalNumber. */
  async saveStockPart(input: unknown, rawOriginal?: unknown): Promise<Part> {
    const part = validatePartInput(input)
    const original = typeof rawOriginal === 'string' ? normalizePartNumber(rawOriginal.slice(0, 100)) : ''

    await this.db.transaction(async (tx) => {
      if (original && original !== part.number) {
        // Прежняя запись уходит со склада. В справочнике она остаётся, только если по ней есть заказы.
        await tx.run('DELETE FROM parts WHERE number = ? AND use_count = 0', [original])
        await tx.run('UPDATE parts SET stock_qty = 0 WHERE number = ?', [original])
      }
      if (original !== part.number) {
        const existing = await tx.get<{ stock_qty: number }>('SELECT stock_qty FROM parts WHERE number = ?', [
          part.number
        ])
        if (existing?.stock_qty) {
          throw new ValidationError(`Запчасть с артикулом ${part.number} уже на складе`)
        }
      }
      await tx.run(
        `INSERT INTO parts (number, name, name_key, use_count, stock_qty) VALUES (?, ?, ?, 0, ?)
         ON CONFLICT(number) DO UPDATE SET name = excluded.name, name_key = excluded.name_key, stock_qty = excluded.stock_qty`,
        [part.number, part.name, part.name.toLowerCase(), part.stockQuantity]
      )
    })

    return part
  }

  /** Меняет количество запчасти, которая стоит на складе. */
  async setStockQuantity(rawNumber: unknown, quantity: unknown): Promise<Part> {
    const number = typeof rawNumber === 'string' ? normalizePartNumber(rawNumber.slice(0, 100)) : ''
    if (!number) throw new ValidationError('Укажите артикул')
    if (!isValidStockQuantity(quantity)) throw new ValidationError('Количество — целое число от 1')

    const result = await this.db.run('UPDATE parts SET stock_qty = ? WHERE number = ? AND stock_qty > 0', [
      quantity,
      number
    ])
    if (result.changes === 0) throw new ValidationError(`Запчасти ${number} нет на складе — обновите список`)
    const row = await this.db.get<PartRow>('SELECT number, name, stock_qty FROM parts WHERE number = ?', [number])
    return toPart(row!)
  }

  /** Убирает запчасть со склада. История заказов по ней не меняется. */
  async removeStockPart(rawNumber: string): Promise<void> {
    const number = normalizePartNumber(rawNumber.slice(0, 100))
    if (!number) throw new ValidationError('Укажите артикул')
    // Никогда не заказанную запчасть удаляем целиком — иначе она останется в справочнике мусором.
    await this.db.run('DELETE FROM parts WHERE number = ? AND use_count = 0', [number])
    await this.db.run('UPDATE parts SET stock_qty = 0 WHERE number = ?', [number])
  }

  /**
   * Заявки на ремонт — все или только одного клиента. С activeOnly — только в работе: не выполненные.
   * По умолчанию срочные сверху, внутри одной срочности — новые сверху; с sort 'date' — просто новые сверху.
   * limit оставляет первые N заявок списка (целое от 1 до 200).
   */
  async listRepairs(rawPhone?: string, options: RepairListOptions = {}): Promise<Repair[]> {
    const phone = typeof rawPhone === 'string' ? normalizePhone(rawPhone) : ''
    const conditions: string[] = []
    const values: unknown[] = []
    if (phone) {
      conditions.push('r.client_phone = ?')
      values.push(phone)
    }
    if (options?.activeOnly === true) conditions.push("r.status <> 'done'")

    const orderBy =
      options?.sort === 'date'
        ? 'r.created_at DESC, r.id DESC'
        : `${REPAIR_URGENCY_RANK}, r.created_at DESC, r.id DESC`
    const limit =
      typeof options?.limit === 'number' && Number.isFinite(options.limit)
        ? Math.min(200, Math.max(1, Math.floor(options.limit)))
        : null
    const rows = await this.db.all<RepairRow>(
      `${REPAIR_SELECT} ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''} ORDER BY ${orderBy}${
        limit === null ? '' : ' LIMIT ?'
      }`,
      limit === null ? values : [...values, limit]
    )
    return rows.map(toRepair)
  }

  /** Создаёт (id не задан) или обновляет заявку на ремонт. Клиент создаётся по ходу дела. */
  async saveRepair(input: unknown, id?: number): Promise<Repair> {
    const repair = validateRepairInput(input)
    const repairId = await this.db.transaction(async (tx) => {
      if (id !== undefined) {
        const existing = await tx.get<{ id: number }>('SELECT id FROM repairs WHERE id = ?', [id])
        if (!existing) throw new ValidationError('Заявка не найдена — возможно, она уже удалена')
      }

      const now = nowISO()
      await upsertClient(tx, repair.clientPhone, repair.clientName, now)

      let resultId: number
      if (id !== undefined) {
        await tx.run(
          `UPDATE repairs
           SET client_phone = ?, device_name = ?, description = ?, work_done = ?, cost = ?, status = ?, urgency = ?, updated_at = ?
           WHERE id = ?`,
          [
            repair.clientPhone,
            repair.deviceName,
            repair.description,
            repair.workDone,
            repair.cost,
            repair.status,
            repair.urgency,
            now,
            id
          ]
        )
        resultId = id
      } else {
        const result = await tx.run(
          `INSERT INTO repairs (client_phone, device_name, description, work_done, cost, status, urgency, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            repair.clientPhone,
            repair.deviceName,
            repair.description,
            repair.workDone,
            repair.cost,
            repair.status,
            repair.urgency,
            now,
            now
          ]
        )
        resultId = result.lastID
      }
      return resultId
    })

    const saved = await this.getRepair(repairId)
    if (!saved) throw new ValidationError('Заявка не найдена — возможно, она уже удалена')
    return saved
  }

  /** Меняет статус и/или срочность заявки — прямо в карточке, без формы. */
  async updateRepair(id: number, patch: RepairPatch): Promise<Repair> {
    const sets: string[] = []
    const values: string[] = []
    if (patch?.status !== undefined) {
      if (!REPAIR_STATUS_ORDER.includes(patch.status)) throw new ValidationError('Неизвестный статус заявки')
      sets.push('status = ?')
      values.push(patch.status)
    }
    if (patch?.urgency !== undefined) {
      if (!REPAIR_URGENCY_ORDER.includes(patch.urgency)) throw new ValidationError('Неизвестная срочность заявки')
      sets.push('urgency = ?')
      values.push(patch.urgency)
    }
    if (sets.length === 0) throw new ValidationError('Укажите новый статус или срочность заявки')

    const result = await this.db.run(`UPDATE repairs SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, [
      ...values,
      nowISO(),
      id
    ])
    if (result.changes === 0) throw new ValidationError('Заявка не найдена — возможно, она уже удалена')
    const saved = await this.getRepair(id)
    if (!saved) throw new ValidationError('Заявка не найдена — возможно, она уже удалена')
    return saved
  }

  async deleteRepair(id: number): Promise<void> {
    await this.db.run('DELETE FROM repairs WHERE id = ?', [id])
  }

  /** Заявка целиком; null, если заявки с таким номером нет. Нужно окну печати. */
  async getRepair(id: number): Promise<Repair | null> {
    const row = await this.db.get<RepairRow>(`${REPAIR_SELECT} WHERE r.id = ?`, [id])
    return row ? toRepair(row) : null
  }
}
