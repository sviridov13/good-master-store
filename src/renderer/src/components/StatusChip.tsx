import Chip from '@mui/material/Chip'
import type { ChipProps } from '@mui/material/Chip'
import { STATUS_SHORT_LABELS } from '@shared/format'
import type { OrderStatus } from '@shared/types'

const COLORS: Record<OrderStatus, ChipProps['color']> = {
  new: 'default',
  ordered: 'info',
  arrived: 'warning',
  done: 'success',
  cancelled: 'default'
}

export function StatusChip({ status }: { status: OrderStatus }) {
  // «Новый» и «Отменён» — контурные: они не должны перетягивать внимание на себя.
  const outlined = status === 'new' || status === 'cancelled'
  return (
    <Chip
      label={STATUS_SHORT_LABELS[status]}
      color={COLORS[status]}
      variant={outlined ? 'outlined' : 'filled'}
      size="small"
      sx={status === 'cancelled' ? { opacity: 0.75 } : undefined}
    />
  )
}
