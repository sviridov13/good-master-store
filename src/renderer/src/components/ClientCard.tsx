import type { ReactNode } from 'react'
import AddIcon from '@mui/icons-material/Add'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import DirectionsCarIcon from '@mui/icons-material/DirectionsCar'
import PersonIcon from '@mui/icons-material/Person'
import Avatar from '@mui/material/Avatar'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { formatDate, formatMoney, formatPhone, initials } from '@shared/format'
import type { Client } from '@shared/types'
import { MONO_FONT_FAMILY } from '@renderer/theme'

interface Props {
  client: Client
  onNewOrder: () => void
  onNotify: (severity: 'success' | 'error', text: string) => void
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        {label}
      </Typography>
      <Typography variant="body1" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
        {children}
      </Typography>
    </Box>
  )
}

export function ClientCard({ client, onNewOrder, onNotify }: Props) {
  const copyPhone = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(client.phone)
      onNotify('success', 'Телефон скопирован')
    } catch {
      onNotify('error', 'Не удалось скопировать телефон')
    }
  }

  return (
    <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2.5, flexWrap: 'wrap' }}>
        <Avatar sx={{ width: 60, height: 60, bgcolor: 'primary.main', fontSize: 22 }}>
          {initials(client.name) || <PersonIcon />}
        </Avatar>

        <Box sx={{ flexGrow: 1, minWidth: { xs: '100%', sm: 300 } }}>
          <Typography variant="h6" component="div" noWrap>
            {client.name || 'Без имени'}
          </Typography>
          <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
            <Typography variant="body1" sx={{ fontFamily: MONO_FONT_FAMILY, letterSpacing: 0.3 }}>
              {formatPhone(client.phone)}
            </Typography>
            <Tooltip title="Скопировать телефон">
              <IconButton size="small" onClick={() => void copyPhone()} aria-label="Скопировать телефон">
                <ContentCopyIcon sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          </Stack>
          {client.cars.length > 0 && (
            <Stack direction="row" spacing={1} sx={{ mt: 1.25, flexWrap: 'wrap', rowGap: 0.75 }}>
              {client.cars.map((car) => (
                <Tooltip key={car.vin} title={car.vin}>
                  <Chip
                    icon={<DirectionsCarIcon />}
                    label={car.name || car.vin}
                    variant="outlined"
                    color="primary"
                    size="small"
                  />
                </Tooltip>
              ))}
            </Stack>
          )}
        </Box>

        <Stack direction="row" spacing={4} sx={{ alignItems: 'center' }}>
          <Stat label="Заказов">{client.orderCount}</Stat>
          <Stat label="Сумма заказов">{formatMoney(client.totalSpent)}</Stat>
          <Stat label="Последний заказ">{client.lastOrderDate ? formatDate(client.lastOrderDate) : '—'}</Stat>
        </Stack>

        <Button variant="contained" startIcon={<AddIcon />} onClick={onNewOrder}>
          Новый заказ
        </Button>
      </Box>
    </Paper>
  )
}
