import { useEffect, useState } from 'react'
import PrintIcon from '@mui/icons-material/Print'
import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import InputAdornment from '@mui/material/InputAdornment'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import {
  formatPhone,
  isValidPhone,
  normalizePhone,
  parseNumber,
  REPAIR_STATUS_LABELS,
  REPAIR_STATUS_ORDER,
  REPAIR_URGENCY_LABELS,
  REPAIR_URGENCY_ORDER
} from '@shared/format'
import type { ClientSummary, Repair, RepairInput, RepairStatus, RepairUrgency } from '@shared/types'
import { api, errorMessage } from '@renderer/lib/api'
import { useDebouncedValue } from '@renderer/lib/hooks'

export interface RepairDialogRequest {
  /** Уникальный номер запроса: по нему диалог понимает, что открыли другую заявку. */
  key: number
  /** Изменяемая заявка. Если нет — создаётся новая. */
  repair?: Repair
  /** Телефон, подставленный в новую форму. */
  phone?: string
}

interface Props {
  request: RepairDialogRequest
  onClose: () => void
  onSaved: (repair: Repair, created: boolean) => void
  /** Открывает окно печати заявки — то же, что кнопка на карточке заявки. */
  onPrint: (repair: Repair) => void
}

interface Draft {
  clientPhone: string
  clientName: string
  deviceName: string
  description: string
  workDone: string
  cost: string
  status: RepairStatus
  urgency: RepairUrgency
}

const TWO_COLUMNS = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } } as const

function createDraft(request: RepairDialogRequest): Draft {
  if (request.repair) {
    const { repair } = request
    return {
      clientPhone: formatPhone(repair.clientPhone),
      clientName: repair.clientName,
      deviceName: repair.deviceName,
      description: repair.description,
      workDone: repair.workDone,
      // Нулевую стоимость показываем пустой — это необязательное поле.
      cost: repair.cost ? String(repair.cost) : '',
      status: repair.status,
      urgency: repair.urgency
    }
  }
  // Новая заявка — «новая» со средней срочностью.
  return {
    clientPhone: request.phone ?? '',
    clientName: '',
    deviceName: '',
    description: '',
    workDone: '',
    cost: '',
    status: 'new',
    urgency: 'normal'
  }
}

function validateDraft(draft: Draft): string | null {
  if (!isValidPhone(normalizePhone(draft.clientPhone))) return 'Укажите корректный номер телефона клиента'
  if (!draft.deviceName.trim()) return 'Укажите название техники'
  if (!draft.description.trim()) return 'Опишите неисправность'
  if (draft.cost.trim()) {
    const cost = parseNumber(draft.cost)
    if (cost === null || cost < 0) return 'Стоимость ремонта должна быть неотрицательным числом'
  }
  return null
}

/** Данные формы в том виде, в каком заявка хранится в базе. */
function buildInput(draft: Draft): RepairInput {
  return {
    clientPhone: normalizePhone(draft.clientPhone),
    clientName: draft.clientName.trim(),
    deviceName: draft.deviceName.trim(),
    description: draft.description.trim(),
    workDone: draft.workDone.trim(),
    cost: parseNumber(draft.cost) ?? 0,
    status: draft.status,
    urgency: draft.urgency
  }
}

/** Отличается ли заполненная форма от сохранённой заявки. */
function isChanged(input: RepairInput, repair: Repair): boolean {
  // Стоимость сравниваем с точностью до копеек — с такой слой данных её и хранит.
  return (
    input.clientPhone !== normalizePhone(repair.clientPhone) ||
    input.clientName !== repair.clientName ||
    input.deviceName !== repair.deviceName ||
    input.description !== repair.description ||
    input.workDone !== repair.workDone ||
    Math.round(input.cost * 100) / 100 !== repair.cost ||
    input.status !== repair.status ||
    input.urgency !== repair.urgency
  )
}

/** Форма заявки на ремонт: клиент, техника, неисправность, что сделано, стоимость, статус и срочность. Клиент создаётся по ходу дела. */
export function RepairDialog({ request, onClose, onSaved, onPrint }: Props) {
  const editing = request.repair ?? null
  const [draft, setDraft] = useState<Draft>(() => createDraft(request))
  const [clientOptions, setClientOptions] = useState<ClientSummary[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const phone = normalizePhone(draft.clientPhone)
  const debouncedPhone = useDebouncedValue(draft.clientPhone, 200)

  // Подсказки при вводе телефона — те же клиенты, что и в заказе запчастей.
  useEffect(() => {
    const query = debouncedPhone.trim()
    if (query.length < 2) {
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
  }, [debouncedPhone])

  // Введён полный номер известного клиента — берём его имя.
  useEffect(() => {
    if (!isValidPhone(phone)) return
    let cancelled = false
    api
      .getClient(phone)
      .then((client) => {
        if (cancelled || !client?.name) return
        setDraft((current) => (current.clientName !== client.name ? { ...current, clientName: client.name } : current))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [phone])

  const patch = (value: Partial<Draft>): void => setDraft((current) => ({ ...current, ...value }))

  const handleSubmit = async (): Promise<void> => {
    const problem = validateDraft(draft)
    if (problem) {
      setError(problem)
      return
    }

    setSaving(true)
    setError(null)
    try {
      const saved = await api.saveRepair(buildInput(draft), editing?.id)
      onSaved(saved, !editing)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  // Окно печати читает заявку из базы, поэтому правки в форме сначала сохраняем — иначе в документ
  // ушло бы старое. Без правок заявку не трогаем: сохранение меняло бы дату изменения заявки.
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
        const saved = await api.saveRepair(input, editing.id)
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

  return (
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      maxWidth="sm"
      fullWidth
      scroll="paper"
      aria-labelledby="repair-dialog-title"
    >
      {/* Enter в однострочном поле отправляет форму, в многострочном — переносит строку.
          Штатная проверка required выключена: ошибка показывается внутри формы, как и в остальных диалогах.
          Форма — колонка на всю высоту: заголовок и кнопки остаются на месте, прокручивается только содержимое. */}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void handleSubmit()
        }}
        style={{ display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0 }}
      >
        <DialogTitle id="repair-dialog-title">{editing ? `Заявка № ${editing.id}` : 'Новая заявка на ремонт'}</DialogTitle>
        <DialogContent dividers>
          {/* Отступ сверху — подпись «Телефон» всегда поднята над полем и без него обрезается краем содержимого. */}
          <Stack spacing={2} sx={{ pt: 1.5 }}>
            {error && <Alert severity="error">{error}</Alert>}
            <Box sx={TWO_COLUMNS}>
              <Autocomplete<ClientSummary, false, false, true>
                freeSolo
                options={clientOptions}
                filterOptions={(x) => x}
                inputValue={draft.clientPhone}
                onInputChange={(_event, value) => patch({ clientPhone: value })}
                value={null}
                onChange={(_event, value) => {
                  if (value && typeof value !== 'string') {
                    patch({ clientPhone: formatPhone(value.phone), clientName: value.name })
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
                onChange={(event) => patch({ clientName: event.target.value })}
                placeholder="Иван Иванов"
              />
            </Box>
            <TextField
              label="Название техники"
              required
              value={draft.deviceName}
              onChange={(event) => patch({ deviceName: event.target.value })}
              placeholder="Например, снегоуборщик Honda"
            />
            <TextField
              label="Описание неисправности"
              required
              value={draft.description}
              onChange={(event) => patch({ description: event.target.value })}
              multiline
              minRows={3}
              maxRows={8}
              placeholder="Что случилось — со слов клиента"
            />
            {/* Необязательное: заполняется, когда работа выполнена. */}
            <TextField
              label="Что было сделано"
              value={draft.workDone}
              onChange={(event) => patch({ workDone: event.target.value })}
              multiline
              minRows={3}
              maxRows={8}
              placeholder="Какие работы провели — заполните по завершении"
            />
            <Box sx={TWO_COLUMNS}>
              <TextField
                select
                label="Статус"
                value={draft.status}
                onChange={(event) => patch({ status: event.target.value as RepairStatus })}
              >
                {REPAIR_STATUS_ORDER.map((status) => (
                  <MenuItem key={status} value={status}>
                    {REPAIR_STATUS_LABELS[status]}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Срочность"
                value={draft.urgency}
                onChange={(event) => patch({ urgency: event.target.value as RepairUrgency })}
              >
                {REPAIR_URGENCY_ORDER.map((urgency) => (
                  <MenuItem key={urgency} value={urgency}>
                    {REPAIR_URGENCY_LABELS[urgency]}
                  </MenuItem>
                ))}
              </TextField>
            </Box>
            <TextField
              label="Стоимость ремонта"
              value={draft.cost}
              onChange={(event) => patch({ cost: event.target.value })}
              placeholder="Пока неизвестна"
              slotProps={{
                input: {
                  endAdornment: <InputAdornment position="end">₽</InputAdornment>
                },
                htmlInput: { inputMode: 'decimal', style: { textAlign: 'right' } }
              }}
              sx={{ width: 220 }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          {editing && (
            // Обёртка нужна, чтобы подсказка показывалась и на отключенной кнопке.
            <Tooltip title="Откроет окно печати; изменения сохранятся">
              <span>
                <Button
                  type="button"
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
          <Button type="submit" variant="contained" disabled={saving}>
            {saving ? 'Сохранение…' : 'Сохранить'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
