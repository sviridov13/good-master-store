import type { OrderStatus, PrintableKind, RepairStatus, RepairUrgency } from './types'

export const STATUS_ORDER: OrderStatus[] = ['new', 'ordered', 'arrived', 'done', 'cancelled']

export const STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'Новый',
  ordered: 'Заказан у поставщика',
  arrived: 'Прибыл на склад',
  done: 'Выдан клиенту',
  cancelled: 'Отменён'
}

/** Короткие подписи для чипов и фильтров. */
export const STATUS_SHORT_LABELS: Record<OrderStatus, string> = {
  new: 'Новый',
  ordered: 'Заказан',
  arrived: 'Прибыл',
  done: 'Выдан',
  cancelled: 'Отменён'
}

/** Статусы заявки на ремонт — по ходу работы. */
export const REPAIR_STATUS_ORDER: RepairStatus[] = ['new', 'in_progress', 'done']

export const REPAIR_STATUS_LABELS: Record<RepairStatus, string> = {
  new: 'Новая',
  in_progress: 'В работе',
  done: 'Выполнена'
}

/** Срочность заявки на ремонт — от низкой к очень срочной; в этом же порядке заявки идут в списке. */
export const REPAIR_URGENCY_ORDER: RepairUrgency[] = ['low', 'normal', 'urgent']

export const REPAIR_URGENCY_LABELS: Record<RepairUrgency, string> = {
  low: 'Низкая',
  normal: 'Средняя',
  urgent: 'Очень срочно'
}

const MIN_PHONE_DIGITS = 10
const MAX_PHONE_DIGITS = 15

/** Приводит телефон к цифрам: «8 (912) 345-67-89» → «79123456789». */
export function normalizePhone(raw: string): string {
  let digits = raw.replace(/\D+/g, '')
  if (digits.length === 11 && digits.startsWith('8')) digits = `7${digits.slice(1)}`
  if (digits.length === 10) digits = `7${digits}`
  return digits
}

export function isValidPhone(phone: string): boolean {
  return phone.length >= MIN_PHONE_DIGITS && phone.length <= MAX_PHONE_DIGITS
}

export function formatPhone(phone: string): string {
  if (phone.length === 11 && phone.startsWith('7')) {
    return `+7 ${phone.slice(1, 4)} ${phone.slice(4, 7)}-${phone.slice(7, 9)}-${phone.slice(9)}`
  }
  return phone
}

/** VIN — 17 символов, латинские буквы и цифры, без учёта регистра. */
export function normalizeVin(raw: string): string {
  return raw.trim().toUpperCase()
}

export function isValidVin(vin: string): boolean {
  return /^[A-Z0-9]{17}$/.test(vin)
}

/** Артикул запчасти: пробелы по краям убираются, регистр приводится к верхнему. */
export function normalizePartNumber(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase()
}

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime())
}

/** Сегодняшняя дата в формате YYYY-MM-DD (локальная зона). */
export function todayISO(): string {
  const d = new Date()
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function formatDate(isoDate: string): string {
  // Дата заказа — это день (YYYY-MM-DD); дата заявки — момент (ISO со временем), у него берём местный день.
  const date = isoDate.includes('T') ? new Date(isoDate) : new Date(`${isoDate}T00:00:00`)
  if (Number.isNaN(date.getTime())) return isoDate
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const moneyFormat = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2
})

export function formatMoney(value: number): string {
  return moneyFormat.format(Math.round(value * 100) / 100)
}

/** Размер файла для человека: «420 КБ», «1,5 МБ», «2 ГБ». */
export function formatBytes(bytes: number): string {
  const units = ['Б', 'КБ', 'МБ', 'ГБ']
  let value = Math.max(0, bytes)
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 ? 0 : value < 10 ? 1 : 0
  return `${value.toFixed(digits).replace('.', ',')} ${units[unit]}`
}

/** «1 250,50» → 1250.5 — цена или стоимость из поля ввода. Пустая строка и мусор дают null. */
export function parseNumber(raw: string): number | null {
  const text = raw.trim()
  if (!text) return null
  const value = Number(text.replace(/\s+/g, '').replace(',', '.'))
  return Number.isFinite(value) ? value : null
}

/** Русское склонение: plural(3, ['заказ', 'заказа', 'заказов']) → «3 заказа». */
export function plural(count: number, forms: [string, string, string]): string {
  const n = Math.abs(count) % 100
  const n1 = n % 10
  if (n > 10 && n < 20) return forms[2]
  if (n1 > 1 && n1 < 5) return forms[1]
  if (n1 === 1) return forms[0]
  return forms[2]
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return ''
  return parts
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

/** Максимальное количество одной запчасти на складе. */
export const MAX_STOCK_QUANTITY = 999999

/** Строка → количество: только целое без знака («12» → 12; «1,5», «-3», «» → null). */
export function parseQuantity(raw: string): number | null {
  const text = raw.trim()
  return /^\d+$/.test(text) ? Number(text) : null
}

/** Количество запчастей на складе — целое число от 1. */
export function isValidStockQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_STOCK_QUANTITY
}

/** Название печатного документа. Им подписаны окно печати и лист, а для PDF — ещё и имя файла. */
export function printableTitle(kind: PrintableKind, id: number): string {
  return kind === 'repair' ? `Заявка на ремонт № ${id}` : `Заказ № ${id}`
}
