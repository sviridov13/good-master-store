import InventoryIcon from '@mui/icons-material/Inventory2'
import PrintIcon from '@mui/icons-material/Print'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { formatDate, formatMoney, formatPhone } from '@shared/format'
import type { OrderSummary } from '@shared/types'
import { MONO_FONT_FAMILY, SCREEN_READER_ONLY_STYLE } from '@renderer/theme'
import { StatusChip } from './StatusChip'

interface Props {
  rows: OrderSummary[]
  onPick: (row: OrderSummary) => void
  /** Открывает окно печати заказа — то же, что значок принтера на карточке заказа. */
  onPrint: (row: OrderSummary) => void
  onNewOrder: () => void
  /** Что показать, когда список пуст. */
  emptyTitle: string
  emptyText: string
}

const COLSPAN = 7

/** Колонка печати: в строке один значок, заголовок — только для программ чтения с экрана. */
const PRINT_CELL = { width: 56, px: 1.5 } as const

/** Список заказов: клик по строке открывает форму этого заказа, значок принтера справа от суммы — печать. */
export function RecentOrders({ rows, onPick, onPrint, onNewOrder, emptyTitle, emptyText }: Props) {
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
            <TableCell sx={PRINT_CELL}>
              <span style={SCREEN_READER_ONLY_STYLE}>Печать</span>
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={COLSPAN}>
                <Stack spacing={1.5} sx={{ alignItems: 'center', py: 7, textAlign: 'center' }}>
                  <InventoryIcon sx={{ fontSize: 44 }} color="disabled" />
                  <Typography variant="subtitle1">{emptyTitle}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 420 }}>
                    {emptyText}
                  </Typography>
                  {/* Вызов без аргументов: клик мышью не должен уходить в открывающий форму обработчик. */}
                  <Button variant="contained" onClick={() => onNewOrder()} sx={{ mt: 1 }}>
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
              <TableCell sx={PRINT_CELL}>
                <Tooltip title={`Печать заказа № ${row.id}`}>
                  <IconButton
                    size="small"
                    aria-label={`Печать заказа № ${row.id}`}
                    onClick={(event) => {
                      // Строка целиком открывает форму заказа — щелчок по печати не должен этого делать.
                      event.stopPropagation()
                      onPrint(row)
                    }}
                  >
                    <PrintIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )
}
