import InventoryIcon from '@mui/icons-material/Inventory2'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import { formatDate, formatMoney, formatPhone } from '@shared/format'
import type { OrderSummary } from '@shared/types'
import { MONO_FONT_FAMILY } from '@renderer/theme'
import { StatusChip } from './StatusChip'

interface Props {
  rows: OrderSummary[]
  onPick: (row: OrderSummary) => void
  onNewOrder: () => void
}

const COLSPAN = 6

/** Список последних заказов на главном экране — быстрая навигация к клиенту. */
export function RecentOrders({ rows, onPick, onNewOrder }: Props) {
  return (
    <TableContainer>
      <Table size="small" sx={{ minWidth: 760 }} aria-label="Последние заказы">
        <TableHead>
          <TableRow>
            <TableCell>№</TableCell>
            <TableCell>Дата</TableCell>
            <TableCell>Клиент</TableCell>
            <TableCell>Автомобиль</TableCell>
            <TableCell>Статус</TableCell>
            <TableCell align="right">Сумма</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={COLSPAN}>
                <Stack spacing={1.5} sx={{ alignItems: 'center', py: 7, textAlign: 'center' }}>
                  <InventoryIcon sx={{ fontSize: 44 }} color="disabled" />
                  <Typography variant="subtitle1">Заказов пока нет</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 420 }}>
                    Создайте первый заказ — клиент и его автомобиль сохранятся автоматически, а по
                    номеру телефона потом можно будет открыть историю заказов.
                  </Typography>
                  <Button variant="contained" onClick={onNewOrder} sx={{ mt: 1 }}>
                    Создать заказ
                  </Button>
                </Stack>
              </TableCell>
            </TableRow>
          )}
          {rows.map((row) => (
            <TableRow key={row.id} hover sx={{ cursor: 'pointer' }} onClick={() => onPick(row)}>
              <TableCell sx={{ fontFamily: MONO_FONT_FAMILY, whiteSpace: 'nowrap' }}>№ {row.id}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(row.orderDate)}</TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {row.clientName || 'Без имени'}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {formatPhone(row.clientPhone)}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2">{row.carName || 'Без названия'}</Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: 'block', fontFamily: MONO_FONT_FAMILY }}
                >
                  {row.carVin}
                </Typography>
              </TableCell>
              <TableCell>
                <StatusChip status={row.status} />
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                {formatMoney(row.total)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )
}
