import Chip from '@mui/material/Chip'
import type { ChipProps } from '@mui/material/Chip'
import { REPAIR_STATUS_LABELS, REPAIR_URGENCY_LABELS } from '@shared/format'
import type { RepairStatus, RepairUrgency } from '@shared/types'

const STATUS_COLORS: Record<RepairStatus, ChipProps['color']> = {
  new: 'default',
  in_progress: 'info',
  done: 'success'
}

/** Статус заявки на ремонт. «Новая» — контурная: не должна перетягивать внимание. */
export function RepairStatusChip({ status }: { status: RepairStatus }) {
  return (
    <Chip
      label={REPAIR_STATUS_LABELS[status]}
      color={STATUS_COLORS[status]}
      variant={status === 'new' ? 'outlined' : 'filled'}
      size="small"
    />
  )
}

/** Срочность заявки на ремонт. Залитая красная — только у очень срочных, остальные контурные. */
export function RepairUrgencyChip({ urgency }: { urgency: RepairUrgency }) {
  const urgent = urgency === 'urgent'
  return (
    <Chip
      label={REPAIR_URGENCY_LABELS[urgency]}
      color={urgent ? 'error' : 'default'}
      variant={urgent ? 'filled' : 'outlined'}
      size="small"
    />
  )
}
