import type { ReactNode } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { formatDate, formatDateTime, formatMoney, formatPhone } from '@shared/format'
import type { Order } from '@shared/types'
import { StatusChip } from '@renderer/components/StatusChip'
import { MONO_FONT_FAMILY } from '@renderer/theme'

const TEXT = '#111827'
const MUTED = '#4b5563'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box>
      <Typography
        component="div"
        sx={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 1.2, textTransform: 'uppercase', color: MUTED }}
      >
        {label}
      </Typography>
      {children}
    </Box>
  )
}

/** Документ заказа — то, что уходит на принтер и в PDF. Повторяет карточку заказа. */
export function OrderDocument({ order }: { order: Order }) {
  return (
    <Box sx={{ color: TEXT, fontSize: 13, lineHeight: 1.45 }}>
      <Box
        className="print-block"
        sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 3 }}
      >
        <Box>
          <Typography component="h1" sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2, m: 0 }}>
            Заказ № {order.id}
          </Typography>
          <Typography sx={{ mt: 0.5, color: MUTED }}>от {formatDate(order.orderDate)}</Typography>
        </Box>
        <StatusChip status={order.status} />
      </Box>

      <Box className="print-block" sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 3, mb: 3 }}>
        <Field label="Клиент">
          <Typography component="div" sx={{ fontWeight: 600 }}>
            {order.clientName || 'Без имени'}
          </Typography>
          <Typography component="div" sx={{ fontFamily: MONO_FONT_FAMILY, letterSpacing: 0.3 }}>
            {formatPhone(order.clientPhone)}
          </Typography>
        </Field>
        <Field label="Автомобиль">
          <Typography component="div" sx={{ fontWeight: 600 }}>
            {order.carName || 'Без названия'}
          </Typography>
          <Typography component="div" sx={{ fontFamily: MONO_FONT_FAMILY, letterSpacing: 0.3 }}>
            {order.carVin}
          </Typography>
        </Field>
      </Box>

      <Box
        component="table"
        className="print-table"
        sx={{
          width: '100%',
          fontSize: 12.5,
          borderCollapse: 'collapse',
          '& th, & td': { border: '1px solid #9aa3b2', padding: '6px 10px', textAlign: 'left', verticalAlign: 'top' },
          '& th': { bgcolor: '#eef1f6', fontWeight: 700 },
          '& .num': { textAlign: 'right', whiteSpace: 'nowrap' }
        }}
      >
        <thead>
          <tr>
            <th style={{ width: '22%' }}>Артикул</th>
            <th>Наименование</th>
            <th className="num" style={{ width: '9%' }}>
              Кол-во
            </th>
            <th className="num" style={{ width: '14%' }}>
              Цена
            </th>
            <th className="num" style={{ width: '15%' }}>
              Сумма
            </th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id}>
              <td style={{ fontFamily: MONO_FONT_FAMILY, whiteSpace: 'nowrap' }}>{item.partNumber}</td>
              <td>{item.partName}</td>
              <td className="num">{item.quantity}</td>
              <td className="num">{item.price ? formatMoney(item.price) : '—'}</td>
              <td className="num">{item.price ? formatMoney(item.quantity * item.price) : '—'}</td>
            </tr>
          ))}
          {/* Итог — строка таблицы, а не tfoot: tfoot напечатался бы внизу каждого листа. */}
          <tr className="print-total">
            <td colSpan={4} className="num" style={{ fontWeight: 700 }}>
              Итого
            </td>
            <td className="num" style={{ fontWeight: 700 }}>
              {formatMoney(order.total)}
            </td>
          </tr>
        </tbody>
      </Box>

      {order.comment && (
        <Box className="print-block" sx={{ mt: 3 }}>
          <Field label="Комментарий">
            <Typography component="div" sx={{ whiteSpace: 'pre-wrap' }}>
              {order.comment}
            </Typography>
          </Field>
        </Box>
      )}

      <Typography sx={{ mt: 4, fontSize: 11, color: '#6b7280' }}>
        Создан {formatDateTime(order.createdAt)} · изменён {formatDateTime(order.updatedAt)}
      </Typography>
    </Box>
  )
}
