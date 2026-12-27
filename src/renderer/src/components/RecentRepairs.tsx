import HandymanIcon from '@mui/icons-material/Handyman'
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
import type { Repair } from '@shared/types'
import { MONO_FONT_FAMILY, SCREEN_READER_ONLY_STYLE } from '@renderer/theme'
import { RepairStatusChip, RepairUrgencyChip } from './RepairChips'

interface Props {
  rows: Repair[]
  onPick: (repair: Repair) => void
  /** Открывает окно печати заявки — то же, что значок принтера на карточке заявки. */
  onPrint: (repair: Repair) => void
  onNewRepair: () => void
  /** Что показать, когда список пуст. */
  emptyTitle: string
  emptyText: string
}

const COLSPAN = 8

/** Колонка печати: в строке один значок, заголовок — только для программ чтения с экрана. */
const PRINT_CELL = { width: 56, px: 1.5 } as const

/** Список заявок на ремонт: клик по строке открывает форму этой заявки, значок принтера справа от стоимости — печать. */
export function RecentRepairs({ rows, onPick, onPrint, onNewRepair, emptyTitle, emptyText }: Props) {
  return (
    <TableContainer>
      <Table size="small" sx={{ minWidth: 880 }} aria-label="Последние заявки">
        <TableHead>
          <TableRow>
            <TableCell>№</TableCell>
            <TableCell>Дата</TableCell>
            <TableCell>Клиент</TableCell>
            <TableCell>Техника</TableCell>
            <TableCell>Статус</TableCell>
            <TableCell>Срочность</TableCell>
            <TableCell align="right">Стоимость</TableCell>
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
                  <HandymanIcon sx={{ fontSize: 44 }} color="disabled" />
                  <Typography variant="subtitle1">{emptyTitle}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 420 }}>
                    {emptyText}
                  </Typography>
                  {/* Вызов без аргументов: клик мышью не должен уходить в открывающий форму обработчик. */}
                  <Button variant="contained" onClick={() => onNewRepair()} sx={{ mt: 1 }}>
                    Новая заявка
                  </Button>
                </Stack>
              </TableCell>
            </TableRow>
          )}
          {rows.map((row) => (
            <TableRow key={row.id} hover sx={{ cursor: 'pointer' }} onClick={() => onPick(row)}>
              <TableCell sx={{ fontFamily: MONO_FONT_FAMILY, whiteSpace: 'nowrap' }}>№ {row.id}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(row.createdAt)}</TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {row.clientName || 'Без имени'}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                  {formatPhone(row.clientPhone)}
                </Typography>
              </TableCell>
              <TableCell sx={{ maxWidth: 360 }}>
                <Typography variant="body2">{row.deviceName}</Typography>
                <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                  {row.description}
                </Typography>
              </TableCell>
              <TableCell>
                <RepairStatusChip status={row.status} />
              </TableCell>
              <TableCell>
                <RepairUrgencyChip urgency={row.urgency} />
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                {row.cost ? formatMoney(row.cost) : '—'}
              </TableCell>
              <TableCell sx={PRINT_CELL}>
                <Tooltip title={`Печать заявки № ${row.id}`}>
                  <IconButton
                    size="small"
                    aria-label={`Печать заявки № ${row.id}`}
                    onClick={(event) => {
                      // Строка целиком открывает форму заявки — щелчок по печати не должен этого делать.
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
