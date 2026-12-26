import DeleteIcon from '@mui/icons-material/Delete'
import DirectionsCarIcon from '@mui/icons-material/DirectionsCar'
import EditIcon from '@mui/icons-material/Edit'
import PrintIcon from '@mui/icons-material/Print'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { formatDate, formatDateTime, formatMoney, STATUS_LABELS, STATUS_ORDER } from '@shared/format'
import type { Order, OrderStatus } from '@shared/types'
import { MONO_FONT_FAMILY } from '@renderer/theme'
import { StatusChip } from './StatusChip'

interface Props {
  order: Order
  onEdit: (order: Order) => void
  onDelete: (order: Order) => void
  onStatusChange: (order: Order, status: OrderStatus) => void
  onPrint: (order: Order) => void
}

/** Карточка заказа: клиентский автомобиль, состав, статус и действия. */
export function OrderCard({ order, onEdit, onDelete, onStatusChange, onPrint }: Props) {
  return (
    <Card>
      <Box sx={{ px: 2.5, pt: 2, display: 'flex', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
        <Box sx={{ flexGrow: 1, minWidth: { xs: '100%', md: 300 } }}>
          <Typography variant="subtitle1" component="div">
            Заказ № {order.id}
            <Typography component="span" variant="body2" color="text.secondary" sx={{ ml: 1.5 }}>
              {formatDate(order.orderDate)}
            </Typography>
          </Typography>
          <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
            <Chip
              icon={<DirectionsCarIcon />}
              label={order.carName || 'Без названия'}
              color="primary"
              variant="outlined"
              size="small"
            />
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ fontFamily: MONO_FONT_FAMILY, letterSpacing: 0.4 }}
            >
              {order.carVin}
            </Typography>
          </Stack>
        </Box>

        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <TextField
            select
            value={order.status}
            onChange={(event) => onStatusChange(order, event.target.value as OrderStatus)}
            sx={{ minWidth: 156 }}
            slotProps={{
              select: {
                'aria-label': 'Статус заказа',
                displayEmpty: true,
                renderValue: (value) => <StatusChip status={value as OrderStatus} />
              }
            }}
          >
            {STATUS_ORDER.map((status) => (
              <MenuItem key={status} value={status}>
                {STATUS_LABELS[status]}
              </MenuItem>
            ))}
          </TextField>
          <Tooltip title="Печать заказа">
            <IconButton onClick={() => onPrint(order)} aria-label="Печать заказа">
              <PrintIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Изменить заказ">
            <IconButton onClick={() => onEdit(order)} aria-label="Изменить заказ">
              <EditIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Удалить заказ">
            <IconButton onClick={() => onDelete(order)} aria-label="Удалить заказ" color="error">
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Box>

      <CardContent sx={{ pt: 1.5, '&:last-child': { pb: 2.25 } }}>
        <TableContainer sx={{ border: 1, borderColor: 'divider', borderRadius: 2 }}>
          <Table size="small" aria-label={`Состав заказа № ${order.id}`}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: '24%' }}>Артикул</TableCell>
                <TableCell>Наименование</TableCell>
                <TableCell align="right">Кол-во</TableCell>
                <TableCell align="right">Цена</TableCell>
                <TableCell align="right">Сумма</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {order.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell sx={{ fontFamily: MONO_FONT_FAMILY, whiteSpace: 'nowrap' }}>
                    {item.partNumber}
                  </TableCell>
                  <TableCell>{item.partName}</TableCell>
                  <TableCell align="right">{item.quantity}</TableCell>
                  <TableCell align="right">{item.price ? formatMoney(item.price) : '—'}</TableCell>
                  <TableCell align="right">{item.price ? formatMoney(item.quantity * item.price) : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>

        <Box sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'baseline', gap: 1, mt: 1.5 }}>
          <Typography variant="body2" color="text.secondary">
            Итого
          </Typography>
          <Typography variant="subtitle1">{formatMoney(order.total)}</Typography>
        </Box>

        {order.comment && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>
            Комментарий: {order.comment}
          </Typography>
        )}

        <Typography
          variant="caption"
          color="text.secondary"
          sx={{ display: 'block', mt: 1.5, textAlign: 'right' }}
        >
          Создан {formatDateTime(order.createdAt)} · изменён {formatDateTime(order.updatedAt)}
        </Typography>
      </CardContent>
    </Card>
  )
}
