import DeleteIcon from '@mui/icons-material/Delete'
import EditIcon from '@mui/icons-material/Edit'
import HandymanIcon from '@mui/icons-material/Handyman'
import PrintIcon from '@mui/icons-material/Print'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { alpha } from '@mui/material/styles'
import type { ReactElement } from 'react'
import { formatDateTime, formatMoney, REPAIR_STATUS_LABELS, REPAIR_STATUS_ORDER, REPAIR_URGENCY_LABELS, REPAIR_URGENCY_ORDER } from '@shared/format'
import type { Repair, RepairStatus, RepairUrgency } from '@shared/types'
import { RepairStatusChip, RepairUrgencyChip } from './RepairChips'

interface Props {
  repair: Repair
  onEdit: (repair: Repair) => void
  onDelete: (repair: Repair) => void
  onStatusChange: (repair: Repair, status: RepairStatus) => void
  onUrgencyChange: (repair: Repair, urgency: RepairUrgency) => void
  onPrint: (repair: Repair) => void
}

/**
 * Карточка заявки на ремонт в карточке клиента: техника, неисправность, что сделано и стоимость.
 * Статус и срочность меняются прямо в карточке — как статус заказа. В документ для печати они не входят.
 */
export function RepairCard({ repair, onEdit, onDelete, onStatusChange, onUrgencyChange, onPrint }: Props) {
  // Очень срочную заявку должно быть видно с любого места списка: красная рамка и подкраска.
  const urgent = repair.urgency === 'urgent'
  return (
    <Card
      variant={urgent ? 'outlined' : 'elevation'}
      sx={
        urgent
          ? {
              borderWidth: 2,
              borderColor: 'error.main',
              bgcolor: (theme) => alpha(theme.palette.error.main, theme.palette.mode === 'light' ? 0.07 : 0.16)
            }
          : undefined
      }
    >
      <CardContent sx={{ '&:last-child': { pb: 2 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexGrow: 1, flexBasis: 200, minWidth: 0 }}>
            <HandymanIcon color={urgent ? 'error' : 'action'} sx={{ flexShrink: 0 }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" component="div" noWrap>
                {repair.deviceName}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Принята {formatDateTime(repair.createdAt)}
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexShrink: 0 }}>
            <ChipSelect
              label="Статус заявки"
              value={repair.status}
              options={REPAIR_STATUS_ORDER}
              labels={REPAIR_STATUS_LABELS}
              minWidth={124}
              render={(status) => <RepairStatusChip status={status} />}
              onChange={(status) => onStatusChange(repair, status)}
            />
            <ChipSelect
              label="Срочность заявки"
              value={repair.urgency}
              options={REPAIR_URGENCY_ORDER}
              labels={REPAIR_URGENCY_LABELS}
              minWidth={136}
              render={(urgency) => <RepairUrgencyChip urgency={urgency} />}
              onChange={(urgency) => onUrgencyChange(repair, urgency)}
            />
            <Tooltip title="Печать заявки">
              <IconButton size="small" onClick={() => onPrint(repair)} aria-label={`Печать заявки ${repair.id}`}>
                <PrintIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Изменить заявку">
              <IconButton size="small" onClick={() => onEdit(repair)} aria-label={`Изменить заявку ${repair.id}`}>
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Удалить заявку">
              <IconButton
                size="small"
                onClick={() => onDelete(repair)}
                aria-label={`Удалить заявку ${repair.id}`}
                color="error"
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Box>

        <Typography variant="body2" sx={{ mt: 1.25, whiteSpace: 'pre-wrap' }}>
          <Box component="span" sx={{ fontWeight: 700 }}>
            Неисправность:
          </Box>{' '}
          {repair.description}
        </Typography>
        {/* Строка появляется, когда работы описали, — пустую строку в карточке не показываем. */}
        {repair.workDone && (
          <Typography variant="body2" sx={{ mt: 0.5, whiteSpace: 'pre-wrap' }}>
            <Box component="span" sx={{ fontWeight: 700 }}>
              Что было сделано:
            </Box>{' '}
            {repair.workDone}
          </Typography>
        )}

        <Stack direction="row" spacing={1} sx={{ mt: 1.5, justifyContent: 'flex-end', alignItems: 'baseline' }}>
          <Typography variant="body2" color="text.secondary">
            Стоимость ремонта
          </Typography>
          <Typography variant="subtitle1">{repair.cost ? formatMoney(repair.cost) : 'не указана'}</Typography>
        </Stack>
      </CardContent>
    </Card>
  )
}

interface ChipSelectProps<T extends string> {
  /** Название поля для вспомогательных технологий. */
  label: string
  value: T
  options: readonly T[]
  labels: Record<T, string>
  minWidth: number
  render: (value: T) => ReactElement
  onChange: (value: T) => void
}

/** Выбор значения, у которого в поле показан чип, а не текст, — как статус в карточке заказа. */
function ChipSelect<T extends string>({ label, value, options, labels, minWidth, render, onChange }: ChipSelectProps<T>) {
  return (
    <TextField
      select
      size="small"
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      sx={{ minWidth }}
      slotProps={{
        select: {
          'aria-label': label,
          displayEmpty: true,
          renderValue: (selected) => render(selected as T)
        }
      }}
    >
      {options.map((option) => (
        <MenuItem key={option} value={option}>
          {labels[option]}
        </MenuItem>
      ))}
    </TextField>
  )
}
