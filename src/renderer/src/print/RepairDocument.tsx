import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { formatDate, formatDateTime, formatMoney, formatPhone, printableTitle } from '@shared/format'
import type { Repair } from '@shared/types'
import { MONO_FONT_FAMILY } from '@renderer/theme'
import { DOCUMENT_MUTED, DOCUMENT_TEXT, Field } from './DocumentParts'

/**
 * Документ заявки на ремонт — то, что уходит на принтер и в PDF. Повторяет карточку заявки,
 * но без статуса и срочности: это рабочие пометки мастерской, в документ для клиента они не входят.
 */
export function RepairDocument({ repair }: { repair: Repair }) {
  return (
    <Box sx={{ color: DOCUMENT_TEXT, fontSize: 13, lineHeight: 1.45 }}>
      <Box className="print-block" sx={{ mb: 3 }}>
        <Typography component="h1" sx={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2, m: 0 }}>
          {printableTitle('repair', repair.id)}
        </Typography>
        <Typography sx={{ mt: 0.5, color: DOCUMENT_MUTED }}>от {formatDate(repair.createdAt)}</Typography>
      </Box>

      <Box className="print-block" sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 3, mb: 3 }}>
        <Field label="Клиент">
          <Typography component="div" sx={{ fontWeight: 600 }}>
            {repair.clientName || 'Без имени'}
          </Typography>
          <Typography component="div" sx={{ fontFamily: MONO_FONT_FAMILY, letterSpacing: 0.3 }}>
            {formatPhone(repair.clientPhone)}
          </Typography>
        </Field>
        <Field label="Техника">
          <Typography component="div" sx={{ fontWeight: 600 }}>
            {repair.deviceName}
          </Typography>
        </Field>
      </Box>

      <Box className="print-flow" sx={{ mb: 3 }}>
        <Field label="Неисправность">
          <Typography component="div" sx={{ whiteSpace: 'pre-wrap' }}>
            {repair.description}
          </Typography>
        </Field>
      </Box>

      {repair.workDone && (
        <Box className="print-flow" sx={{ mb: 3 }}>
          <Field label="Что было сделано">
            <Typography component="div" sx={{ whiteSpace: 'pre-wrap' }}>
              {repair.workDone}
            </Typography>
          </Field>
        </Box>
      )}

      <Box className="print-block" sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'baseline', gap: 3, mt: 3 }}>
        <Typography component="div" sx={{ fontWeight: 700 }}>
          Стоимость ремонта
        </Typography>
        <Typography component="div" sx={{ fontWeight: 700, minWidth: 96, textAlign: 'right' }}>
          {repair.cost ? formatMoney(repair.cost) : 'не указана'}
        </Typography>
      </Box>

      <Typography sx={{ mt: 4, fontSize: 11, color: '#6b7280' }}>
        Создана {formatDateTime(repair.createdAt)} · изменена {formatDateTime(repair.updatedAt)}
      </Typography>
    </Box>
  )
}
