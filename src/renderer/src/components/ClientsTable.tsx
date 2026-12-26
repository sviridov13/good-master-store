import PersonIcon from '@mui/icons-material/Person'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import { formatDate, formatPhone } from '@shared/format'
import type { ClientSummary } from '@shared/types'
import { MONO_FONT_FAMILY } from '@renderer/theme'

interface Props {
  rows: ClientSummary[]
  onPick: (client: ClientSummary) => void
}

const COLSPAN = 4

/** Список клиентов — быстрая навигация к карточке клиента. */
export function ClientsTable({ rows, onPick }: Props) {
  return (
    <TableContainer>
      <Table size="small" sx={{ minWidth: 640 }} aria-label="Клиенты">
        <TableHead>
          <TableRow>
            <TableCell>Клиент</TableCell>
            <TableCell align="right">Заказы</TableCell>
            <TableCell align="right">Заявки</TableCell>
            <TableCell>Последний заказ</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={COLSPAN}>
                <Stack spacing={1.5} sx={{ alignItems: 'center', py: 7, textAlign: 'center' }}>
                  <PersonIcon sx={{ fontSize: 44 }} color="disabled" />
                  <Typography variant="subtitle1">Клиентов пока нет</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 420 }}>
                    Клиент добавляется автоматически при первом заказе или заявке на ремонт.
                  </Typography>
                </Stack>
              </TableCell>
            </TableRow>
          )}
          {rows.map((row) => (
            <TableRow key={row.phone} hover sx={{ cursor: 'pointer' }} onClick={() => onPick(row)}>
              <TableCell>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {row.name || 'Без имени'}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ display: 'block', fontFamily: MONO_FONT_FAMILY }}
                >
                  {formatPhone(row.phone)}
                </Typography>
              </TableCell>
              <TableCell align="right">{row.orderCount}</TableCell>
              <TableCell align="right">{row.repairCount}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {row.lastOrderDate ? formatDate(row.lastOrderDate) : '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  )
}
