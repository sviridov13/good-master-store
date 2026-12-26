import { useMemo, useState } from 'react'
import AddIcon from '@mui/icons-material/Add'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { plural, STATUS_ORDER, STATUS_SHORT_LABELS } from '@shared/format'
import type { Order, OrderStatus } from '@shared/types'
import { OrderCard } from './OrderCard'

type StatusFilter = OrderStatus | 'all'

interface Props {
  orders: Order[]
  /** Заголовок блока — нужен, когда в карточке клиента рядом несколько разделов. */
  heading?: string
  onNewOrder: () => void
  onEdit: (order: Order) => void
  onDelete: (order: Order) => void
  onStatusChange: (order: Order, status: OrderStatus) => void
  onPrint: (order: Order) => void
}

/** Заказы клиента: число заказов, фильтр по статусу, кнопка «Новый заказ» и карточки заказов. */
export function ClientOrders({ orders, heading, onNewOrder, onEdit, onDelete, onStatusChange, onPrint }: Props) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const statusCounts = useMemo(() => {
    const counts = new Map<OrderStatus, number>()
    for (const order of orders) counts.set(order.status, (counts.get(order.status) ?? 0) + 1)
    return counts
  }, [orders])

  const visibleOrders = statusFilter === 'all' ? orders : orders.filter((order) => order.status === statusFilter)
  const count = orders.length

  return (
    <>
      {heading && (
        <Typography variant="overline" component="h2" color="text.secondary">
          {heading}
        </Typography>
      )}
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
        <Typography variant="subtitle2" color="text.secondary">
          {count > 0 ? `${count} ${plural(count, ['заказ', 'заказа', 'заказов'])}` : 'Заказов пока нет'}
        </Typography>
        {count > 0 && (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={statusFilter}
            onChange={(_event, value: StatusFilter | null) => {
              if (value) setStatusFilter(value)
            }}
            aria-label="Фильтр заказов по статусу"
          >
            <ToggleButton value="all">Все</ToggleButton>
            {STATUS_ORDER.filter((status) => (statusCounts.get(status) ?? 0) > 0).map((status) => (
              <ToggleButton key={status} value={status}>
                {STATUS_SHORT_LABELS[status]} · {statusCounts.get(status)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        )}
        <Box sx={{ flexGrow: 1 }} />
        <Button variant="outlined" startIcon={<AddIcon />} onClick={onNewOrder} sx={{ flexShrink: 0 }}>
          Новый заказ
        </Button>
      </Stack>

      {visibleOrders.map((order) => (
        <OrderCard
          key={order.id}
          order={order}
          onEdit={onEdit}
          onDelete={onDelete}
          onStatusChange={onStatusChange}
          onPrint={onPrint}
        />
      ))}
    </>
  )
}
