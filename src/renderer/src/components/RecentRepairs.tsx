import HandymanIcon from '@mui/icons-material/Handyman'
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
import type { Repair } from '@shared/types'
import { MONO_FONT_FAMILY } from '@renderer/theme'
import { RepairStatusChip, RepairUrgencyChip } from './RepairChips'

interface Props {
  rows: Repair[]
  onPick: (repair: Repair) => void
  onNewRepair: () => void
  /** Что показать, когда список пуст. */
  emptyTitle: string
  emptyText: string
}

const COLSPAN = 7

/** Список заявок на ремонт — быстрая навигация к клиенту. */
export function RecentRepairs({ rows, onPick, onNewRepair, emptyTitle, emptyText }: Props) {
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
                  <Button variant="contained" onClick={onNewRepair} sx={{ mt: 1 }}>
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
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )
}
