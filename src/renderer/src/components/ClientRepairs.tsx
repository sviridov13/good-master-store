import { useCallback, useEffect, useRef, useState } from 'react'
import AddIcon from '@mui/icons-material/Add'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Stack from '@mui/material/Stack'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { plural, REPAIR_STATUS_LABELS, REPAIR_STATUS_ORDER } from '@shared/format'
import type { Repair, RepairStatus, RepairUrgency } from '@shared/types'
import { api, errorMessage } from '@renderer/lib/api'
import { RepairCard } from './RepairCard'

type StatusFilter = RepairStatus | 'all'

interface Props {
  clientPhone: string
  /** Меняется, когда заявки могли измениться, — список перечитывается. */
  refreshKey: number
  /** Заголовок блока — нужен, когда в карточке клиента рядом несколько разделов. */
  heading?: string
  onNewRepair: () => void
  onEdit: (repair: Repair) => void
  onDelete: (repair: Repair) => void
  onStatusChange: (repair: Repair, status: RepairStatus) => void
  onUrgencyChange: (repair: Repair, urgency: RepairUrgency) => void
  onPrint: (repair: Repair) => void
}

/** Заявки клиента: число заявок, фильтр по статусу, кнопка «Новая заявка» и карточки заявок. */
export function ClientRepairs({
  clientPhone,
  refreshKey,
  heading,
  onNewRepair,
  onEdit,
  onDelete,
  onStatusChange,
  onUrgencyChange,
  onPrint
}: Props) {
  // null, пока список не загрузился, — чтобы не мигнуло «заявок нет».
  const [repairs, setRepairs] = useState<Repair[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const loadSeq = useRef(0)

  const load = useCallback(async (): Promise<void> => {
    const seq = ++loadSeq.current
    try {
      // Все заявки клиента — срочные сверху.
      const list = await api.listRepairs(clientPhone)
      if (seq !== loadSeq.current) return
      setRepairs(list)
      setLoadError(null)
    } catch (err) {
      if (seq !== loadSeq.current) return
      setRepairs([])
      setLoadError(errorMessage(err))
    }
  }, [clientPhone])

  // Обновление — сначала стираем прежний список, потом грузим новый.
  useEffect(() => {
    setRepairs(null)
    void load()
  }, [load, refreshKey])

  const list = repairs ?? []
  const statusCounts = new Map<RepairStatus, number>()
  for (const repair of list) statusCounts.set(repair.status, (statusCounts.get(repair.status) ?? 0) + 1)
  const visible = statusFilter === 'all' ? list : list.filter((repair) => repair.status === statusFilter)
  const count = list.length

  return (
    <>
      {heading && (
        <Typography variant="overline" component="h2" color="text.secondary">
          {heading}
        </Typography>
      )}
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
        <Typography variant="subtitle2" color="text.secondary">
          {repairs === null
            ? '—'
            : count > 0
              ? `${count} ${plural(count, ['заявка', 'заявки', 'заявок'])}`
              : 'Заявок на ремонт пока нет'}
        </Typography>
        {count > 0 && (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={statusFilter}
            onChange={(_event, value: StatusFilter | null) => {
              if (value) setStatusFilter(value)
            }}
            aria-label="Фильтр заявок по статусу"
          >
            <ToggleButton value="all">Все</ToggleButton>
            {REPAIR_STATUS_ORDER.filter((status) => (statusCounts.get(status) ?? 0) > 0).map((status) => (
              <ToggleButton key={status} value={status}>
                {REPAIR_STATUS_LABELS[status]} · {statusCounts.get(status)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        )}
        <Box sx={{ flexGrow: 1 }} />
        <Button variant="outlined" startIcon={<AddIcon />} onClick={onNewRepair} sx={{ flexShrink: 0 }}>
          Новая заявка
        </Button>
      </Stack>

      {loadError && (
        <Alert
          severity="error"
          action={
            <Button color="inherit" size="small" onClick={() => void load()}>
              Повторить
            </Button>
          }
        >
          {loadError}
        </Alert>
      )}

      {repairs === null ? (
        <Stack sx={{ alignItems: 'center', py: 6 }}>
          <CircularProgress size={26} />
        </Stack>
      ) : (
        visible.map((repair) => (
          <RepairCard
            key={repair.id}
            repair={repair}
            onEdit={onEdit}
            onDelete={onDelete}
            onStatusChange={onStatusChange}
            onUrgencyChange={onUrgencyChange}
            onPrint={onPrint}
          />
        ))
      )}
    </>
  )
}
