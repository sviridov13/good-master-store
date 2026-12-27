import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import PrintIcon from '@mui/icons-material/Print'
import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import {
  formatMoney,
  formatPhone,
  isValidDate,
  isValidPhone,
  isValidVin,
  normalizePartNumber,
  normalizePhone,
  normalizeVin,
  parseNumber,
  STATUS_LABELS,
  STATUS_ORDER,
  todayISO
} from '@shared/format'
import type { Car, ClientSummary, Order, OrderInput, OrderStatus, Part } from '@shared/types'
import { api, errorMessage } from '@renderer/lib/api'
import { useDebouncedValue } from '@renderer/lib/hooks'
import { MONO_FONT_FAMILY } from '@renderer/theme'

export interface OrderDialogRequest {
  /** Уникальный номер запроса: по нему диалог понимает, что открыли другой заказ. */
  key: number
  /** Редактируемый заказ. Если нет — создаётся новый. */
  order?: Order
  /** Телефон, подставленный в новую форму. */
  phone?: string
}

interface Props {
  request: OrderDialogRequest | null
  onClose: () => void
  onSaved: (order: Order, created: boolean) => void
  /** Открывает окно печати заказа — то же, что кнопка на карточке заказа. */
  onPrint: (order: Order) => void
}

interface DraftItem {
  key: number
  partNumber: string
  partName: string
  quantity: string
  price: string
  partOptions: Part[]
}

interface Draft {
  clientPhone: string
  clientName: string
  carVin: string
  carName: string
  status: OrderStatus
  orderDate: string
  comment: string
  items: DraftItem[]
}

let itemSeq = 0

function createItem(source?: { partNumber: string; partName: string; quantity: number; price: number }): DraftItem {
  return {
    key: ++itemSeq,
    partNumber: source?.partNumber ?? '',
    partName: source?.partName ?? '',
    quantity: String(source?.quantity ?? 1),
    // Нулевую цену показываем пустой — это необязательное поле.
    price: source && source.price ? String(source.price) : '',
    partOptions: []
  }
}

function createDraft(request: OrderDialogRequest | null): Draft {
  if (request?.order) {
    const { order } = request
    return {
      clientPhone: formatPhone(order.clientPhone),
      clientName: order.clientName,
      carVin: order.carVin,
      carName: order.carName,
      status: order.status,
      orderDate: order.orderDate,
      comment: order.comment,
      items: order.items.map((item) => createItem(item))
    }
  }
  return {
    clientPhone: request?.phone ?? '',
    clientName: '',
    carVin: '',
    carName: '',
    status: 'new',
    orderDate: todayISO(),
    comment: '',
    items: [createItem()]
  }
}

/** Поиск по справочнику запчастей с кэшем: одинаковые запросы не ходят в базу дважды. */
const partsCache = new Map<string, Promise<Part[]>>()

function searchParts(query: string): Promise<Part[]> {
  const key = normalizePartNumber(query)
  if (!key) return Promise.resolve([])
  let pending = partsCache.get(key)
  if (!pending) {
    pending = api.searchParts(key).catch((err: unknown) => {
      partsCache.delete(key)
      throw err
    })
    partsCache.set(key, pending)
  }
  return pending
}

function isFilled(item: DraftItem): boolean {
  return Boolean(item.partNumber.trim() || item.partName.trim())
}

/** Данные формы в том виде, в каком заказ хранится в базе. */
function buildInput(draft: Draft): OrderInput {
  return {
    clientPhone: normalizePhone(draft.clientPhone),
    clientName: draft.clientName.trim(),
    carVin: normalizeVin(draft.carVin),
    carName: draft.carName.trim(),
    status: draft.status,
    orderDate: draft.orderDate,
    comment: draft.comment.trim(),
    items: draft.items
      .filter(isFilled)
      .map((item) => ({
        partNumber: normalizePartNumber(item.partNumber),
        partName: item.partName.trim(),
        quantity: parseNumber(item.quantity) ?? 1,
        price: parseNumber(item.price) ?? 0
      }))
  }
}

/** Отличается ли заполненная форма от сохранённого заказа. */
function isChanged(input: OrderInput, order: Order): boolean {
  const sameOrder =
    input.clientPhone === normalizePhone(order.clientPhone) &&
    input.clientName === order.clientName &&
    input.carVin === normalizeVin(order.carVin) &&
    input.carName === order.carName &&
    input.status === order.status &&
    input.orderDate === order.orderDate &&
    input.comment === order.comment
  if (!sameOrder || input.items.length !== order.items.length) return true
  // Артикул сравниваем без учёта регистра и лишних пробелов — как слой данных.
  return input.items.some(
    (item, index) =>
      item.partNumber !== normalizePartNumber(order.items[index].partNumber) ||
      item.partName !== order.items[index].partName ||
      item.quantity !== order.items[index].quantity ||
      item.price !== order.items[index].price
  )
}

function validateDraft(draft: Draft): string | null {
  if (!isValidPhone(normalizePhone(draft.clientPhone))) return 'Укажите корректный номер телефона клиента'
  if (!isValidVin(normalizeVin(draft.carVin))) return 'VIN должен состоять из 17 латинских букв и цифр'
  if (!isValidDate(draft.orderDate)) return 'Укажите дату заказа'

  const filled = draft.items.filter(isFilled)
  if (filled.length === 0) return 'Добавьте хотя бы одну запчасть'

  for (const [index, item] of filled.entries()) {
    const label = `Позиция ${index + 1}: `
    if (!item.partNumber.trim()) return `${label}укажите артикул`
    if (!item.partName.trim()) return `${label}укажите название`
    const quantity = parseNumber(item.quantity)
    if (quantity === null || !Number.isInteger(quantity) || quantity < 1) {
      return `${label}количество — целое число от 1`
    }
    if (item.price.trim()) {
      const price = parseNumber(item.price)
      if (price === null || price < 0) return `${label}цена должна быть неотрицательным числом`
    }
  }
  return null
}

function Section({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
      <Typography variant="overline" color="primary" sx={{ fontWeight: 700, letterSpacing: 1.4 }}>
        {title}
      </Typography>
      {action}
    </Box>
  )
}

const TWO_COLUMNS = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } } as const

/** Форма заказа: клиент → автомобиль → состав. Клиент, автомобиль и запчасти создаются по ходу дела. */
export function OrderDialog({ request, onClose, onSaved, onPrint }: Props) {
  const open = request !== null
  const editing = request?.order ?? null

  const [draftKey, setDraftKey] = useState<number | null>(null)
  const [draft, setDraft] = useState<Draft>(() => createDraft(request))
  const [clientOptions, setClientOptions] = useState<ClientSummary[]>([])
  const [vinOptions, setVinOptions] = useState<Car[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const searchTimers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  // Пришёл другой запрос — показываем другую форму. Сброс при рендере, а не в эффекте,
  // чтобы не мигнула форма предыдущего заказа.
  if (request && request.key !== draftKey) {
    setDraftKey(request.key)
    setDraft(createDraft(request))
    setError(null)
    setClientOptions([])
    setVinOptions([])
  }

  // Пока форма была закрыта, склад мог измениться — кэш подсказок мог устареть.
  useEffect(() => {
    partsCache.clear()
  }, [draftKey])

  useEffect(
    () => () => {
      for (const timer of searchTimers.current.values()) clearTimeout(timer)
      searchTimers.current.clear()
    },
    []
  )

  const phone = normalizePhone(draft.clientPhone)
  const vin = normalizeVin(draft.carVin)
  const debouncedPhone = useDebouncedValue(draft.clientPhone, 200)

  // Подсказки при вводе телефона.
  useEffect(() => {
    const query = debouncedPhone.trim()
    if (!open || query.length < 2) {
      setClientOptions([])
      return
    }
    let cancelled = false
    api
      .searchClients(query)
      .then((found) => {
        if (!cancelled) setClientOptions(found)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [open, debouncedPhone])

  // Введён полный номер известного клиента — берём его имя и автомобили.
  useEffect(() => {
    if (!open || !isValidPhone(phone)) return
    let cancelled = false
    api
      .getClient(phone)
      .then((client) => {
        if (cancelled || !client) return
        setVinOptions(client.cars)
        if (client.name) {
          setDraft((current) =>
            current && current.clientName !== client.name ? { ...current, clientName: client.name } : current
          )
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [open, phone])

  // Введён полный VIN — подсказываем название автомобиля, если он уже есть в базе.
  useEffect(() => {
    if (!open || !isValidVin(vin)) return
    let cancelled = false
    api
      .getCar(vin)
      .then((car) => {
        if (cancelled || !car) return
        setVinOptions((list) => (list.some((item) => item.vin === car.vin) ? list : [car, ...list]))
        if (car.name) {
          setDraft((current) =>
            current && normalizeVin(current.carVin) === car.vin && !current.carName.trim()
              ? { ...current, carName: car.name }
              : current
          )
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [open, vin])

  const patchDraft = (patch: Partial<Draft>): void => setDraft((current) => (current ? { ...current, ...patch } : current))

  const patchItem = (key: number, patch: Partial<DraftItem>): void =>
    setDraft((current) =>
      current ? { ...current, items: current.items.map((item) => (item.key === key ? { ...item, ...patch } : item)) } : current
    )

  const addItem = (): void => setDraft((current) => (current ? { ...current, items: [...current.items, createItem()] } : current))

  const removeItem = (key: number): void =>
    setDraft((current) => {
      if (!current) return current
      // Последнюю строку не убираем, а очищаем — форма не должна остаться пустой.
      const rest = current.items.filter((item) => item.key !== key)
      return { ...current, items: rest.length > 0 ? rest : [createItem()] }
    })

  const schedulePartSearch = (key: number, query: string): void => {
    const previous = searchTimers.current.get(key)
    if (previous) clearTimeout(previous)
    searchTimers.current.set(
      key,
      setTimeout(() => {
        searchTimers.current.delete(key)
        searchParts(query)
          .then((parts) => patchItem(key, { partOptions: parts }))
          .catch(() => undefined)
      }, 200)
    )
  }

  // Ушли из поля артикула, не выбрав подсказку, — если номер точно совпал со справочником, подтягиваем название.
  const autofillPartName = (item: DraftItem): void => {
    const number = normalizePartNumber(item.partNumber)
    if (!number || item.partName.trim()) return
    searchParts(number)
      .then((parts) => {
        const exact = parts.find((part) => part.number === number)
        if (exact) patchItem(item.key, { partName: exact.name })
      })
      .catch(() => undefined)
  }

  const handleSubmit = async (): Promise<void> => {
    const problem = validateDraft(draft)
    if (problem) {
      setError(problem)
      return
    }

    const input = buildInput(draft)

    setSaving(true)
    setError(null)
    try {
      const saved = editing ? await api.saveOrder(input, editing.id) : await api.saveOrder(input)
      onSaved(saved, !editing)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  // Окно печати читает заказ из базы, поэтому правки в форме сначала сохраняем — иначе в документ
  // ушло бы старое. Без правок заказ не трогаем: сохранение меняло бы дату изменения заказа.
  const handlePrint = async (): Promise<void> => {
    if (!editing) return
    const input = buildInput(draft)
    const changed = isChanged(input, editing)
    if (changed) {
      const problem = validateDraft(draft)
      if (problem) {
        setError(problem)
        return
      }
    }

    setSaving(true)
    setError(null)
    try {
      if (changed) {
        const saved = await api.saveOrder(input, editing.id)
        onSaved(saved, false)
        onPrint(saved)
      } else {
        onClose()
        onPrint(editing)
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const filledItems = draft.items.filter(isFilled)
  const total = filledItems.reduce((sum, item) => {
    const quantity = parseNumber(item.quantity) ?? 0
    const price = parseNumber(item.price) ?? 0
    return sum + quantity * price
  }, 0)

  return (
    <Dialog
      open={open}
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth="md"
      scroll="paper"
      aria-labelledby="order-dialog-title"
    >
      <DialogTitle id="order-dialog-title">{editing ? `Заказ № ${editing.id}` : 'Новый заказ'}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2.5}>
          {error && (
            <Alert severity="error" sx={{ whiteSpace: 'pre-line' }}>
              {error}
            </Alert>
          )}

          <Stack spacing={1.25}>
            <Section title="Клиент" />
            <Box sx={TWO_COLUMNS}>
              <Autocomplete<ClientSummary, false, false, true>
                freeSolo
                options={clientOptions}
                filterOptions={(x) => x}
                inputValue={draft.clientPhone}
                onInputChange={(_event, value) => patchDraft({ clientPhone: value })}
                value={null}
                onChange={(_event, value) => {
                  if (value && typeof value !== 'string') {
                    patchDraft({ clientPhone: formatPhone(value.phone), clientName: value.name })
                  }
                }}
                getOptionLabel={(option) => (typeof option === 'string' ? option : formatPhone(option.phone))}
                isOptionEqualToValue={(option, value) =>
                  option.phone === (typeof value === 'string' ? value : value.phone)
                }
                noOptionsText="Новый клиент — продолжите заполнение"
                renderOption={(props, option) => {
                  const { key, ...rest } = props
                  return (
                    <li key={key} {...rest}>
                      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                          {option.name || 'Без имени'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {formatPhone(option.phone)}
                        </Typography>
                      </Box>
                    </li>
                  )
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Телефон"
                    required
                    placeholder="+7 900 123-45-67"
                    slotProps={{ ...params.slotProps, inputLabel: { ...params.slotProps.inputLabel, shrink: true } }}
                  />
                )}
              />
              <TextField
                label="Имя"
                value={draft.clientName}
                onChange={(event) => patchDraft({ clientName: event.target.value })}
                placeholder="Иван Иванов"
              />
            </Box>
          </Stack>

          <Stack spacing={1.25}>
            <Section title="Автомобиль" />
            <Box sx={TWO_COLUMNS}>
              <Autocomplete<Car, false, false, true>
                freeSolo
                options={vinOptions}
                filterOptions={(x) => x}
                inputValue={draft.carVin}
                onInputChange={(_event, value) => patchDraft({ carVin: value.toUpperCase() })}
                value={null}
                onChange={(_event, value) => {
                  if (value && typeof value !== 'string') patchDraft({ carVin: value.vin, carName: value.name })
                }}
                getOptionLabel={(option) => (typeof option === 'string' ? option : option.vin)}
                isOptionEqualToValue={(option, value) => option.vin === (typeof value === 'string' ? value : value.vin)}
                noOptionsText={
                  isValidVin(vin) ? 'Автомобиль ещё не сохранён' : 'VIN — 17 символов; начните вводить существующий VIN'
                }
                renderOption={(props, option) => {
                  const { key, ...rest } = props
                  return (
                    <li key={key} {...rest}>
                      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                          {option.name || 'Без названия'}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{ fontFamily: MONO_FONT_FAMILY, letterSpacing: 0.4 }}
                        >
                          {option.vin}
                        </Typography>
                      </Box>
                    </li>
                  )
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="VIN"
                    required
                    placeholder="XTA21099000000000"
                    slotProps={{ ...params.slotProps, inputLabel: { ...params.slotProps.inputLabel, shrink: true } }}
                  />
                )}
              />
              <TextField
                label="Название автомобиля"
                value={draft.carName}
                onChange={(event) => patchDraft({ carName: event.target.value })}
                placeholder="Toyota Camry 2018"
              />
            </Box>
          </Stack>

          <Stack spacing={1.25}>
            <Section title="Заказ" />
            <Box sx={TWO_COLUMNS}>
              <TextField
                label="Дата заказа"
                type="date"
                required
                value={draft.orderDate}
                onChange={(event) => patchDraft({ orderDate: event.target.value })}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField
                select
                label="Статус"
                value={draft.status}
                onChange={(event) => patchDraft({ status: event.target.value as OrderStatus })}
              >
                {STATUS_ORDER.map((status) => (
                  <MenuItem key={status} value={status}>
                    {STATUS_LABELS[status]}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
          </Stack>

          <Stack spacing={1.25}>
            <Section
              title={`Запчасти · ${filledItems.length}`}
              action={
                <Button size="small" startIcon={<AddIcon />} onClick={addItem}>
                  Добавить позицию
                </Button>
              }
            />
            {draft.items.map((item, index) => (
              <Box
                key={item.key}
                sx={{
                  display: 'grid',
                  gap: 1.25,
                  alignItems: 'start',
                  // Артикул — 30% ширины: выпадающий список подсказок не шире поля, а рядом с артикулом
                  // должна помещаться пометка «В наличии».
                  gridTemplateColumns: {
                    xs: '1fr 1fr 36px',
                    sm: 'minmax(180px, 30%) minmax(0, 1fr) 76px 116px 36px'
                  }
                }}
              >
                <Autocomplete<Part, false, false, true>
                  freeSolo
                  options={item.partOptions}
                  filterOptions={(x) => x}
                  inputValue={item.partNumber}
                  onInputChange={(_event, value) => {
                    patchItem(item.key, { partNumber: value })
                    schedulePartSearch(item.key, value)
                  }}
                  onBlur={() => autofillPartName(item)}
                  value={null}
                  onChange={(_event, value) => {
                    if (value && typeof value !== 'string') {
                      patchItem(item.key, { partNumber: value.number, partName: value.name })
                    }
                  }}
                  getOptionLabel={(option) => (typeof option === 'string' ? option : option.number)}
                  isOptionEqualToValue={(option, value) =>
                    option.number === (typeof value === 'string' ? value : value.number)
                  }
                  noOptionsText="Нет в справочнике — введите название вручную"
                  renderOption={(props, option) => {
                    const { key, ...rest } = props
                    return (
                      <li key={key} {...rest}>
                        <Box sx={{ minWidth: 0 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography variant="body2" sx={{ fontWeight: 600 }}>
                              {option.number}
                            </Typography>
                            {option.stockQuantity > 0 && (
                              <Chip
                                label="В наличии"
                                color="success"
                                size="small"
                                sx={{ ml: 'auto', flexShrink: 0, height: 20, fontSize: 11 }}
                              />
                            )}
                          </Box>
                          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0 }}>
                            <Typography variant="caption" color="text.secondary" noWrap sx={{ minWidth: 0 }}>
                              {option.name}
                            </Typography>
                            {option.stockQuantity > 0 && (
                              <Typography
                                variant="caption"
                                sx={{
                                  ml: 'auto',
                                  flexShrink: 0,
                                  color: 'success.main',
                                  fontWeight: 700,
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {option.stockQuantity} шт.
                              </Typography>
                            )}
                          </Box>
                        </Box>
                      </li>
                    )
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label={`Артикул${index === 0 ? '' : ` (${index + 1})`}`}
                      required
                      placeholder="Номер запчасти"
                    />
                  )}
                />
                <TextField
                  label="Название"
                  required
                  value={item.partName}
                  onChange={(event) => patchItem(item.key, { partName: event.target.value })}
                  placeholder="Тормозные колодки передние"
                  sx={{ display: { xs: 'none', sm: 'block' } }}
                />
                <TextField
                  label="Кол-во"
                  value={item.quantity}
                  onChange={(event) => patchItem(item.key, { quantity: event.target.value })}
                  slotProps={{ htmlInput: { inputMode: 'numeric', style: { textAlign: 'right' } } }}
                />
                <TextField
                  label="Цена"
                  value={item.price}
                  onChange={(event) => patchItem(item.key, { price: event.target.value })}
                  placeholder="0"
                  sx={{ display: { xs: 'none', sm: 'block' } }}
                  slotProps={{
                    input: {
                      endAdornment: <InputAdornment position="end">₽</InputAdornment>
                    },
                    htmlInput: { inputMode: 'decimal', style: { textAlign: 'right' } }
                  }}
                />
                <IconButton
                  onClick={() => removeItem(item.key)}
                  aria-label="Удалить позицию"
                  sx={{ mt: 0.25, color: 'text.secondary' }}
                >
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Box>
            ))}
          </Stack>

          <TextField
            label="Комментарий"
            value={draft.comment}
            onChange={(event) => patchDraft({ comment: event.target.value })}
            multiline
            minRows={2}
            placeholder="Особенности заказа, сроки, предоплата…"
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Typography variant="body2" color="text.secondary" sx={{ mr: 'auto' }}>
          Итого: <b>{formatMoney(total)}</b>
        </Typography>
        {editing && (
          // Обёртка нужна, чтобы подсказка показывалась и на отключенной кнопке.
          <Tooltip title="Откроет окно печати; изменения сохранятся">
            <span>
              <Button
                onClick={() => void handlePrint()}
                disabled={saving}
                startIcon={<PrintIcon />}
                sx={{ mr: 1 }}
              >
                Печать
              </Button>
            </span>
          </Tooltip>
        )}
        <Button onClick={onClose} disabled={saving} color="inherit">
          Отмена
        </Button>
        <Button onClick={() => void handleSubmit()} variant="contained" disabled={saving}>
          {saving ? 'Сохранение…' : 'Сохранить'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
