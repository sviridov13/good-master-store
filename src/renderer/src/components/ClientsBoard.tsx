import { useCallback, useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { plural } from '@shared/format'
import type { ClientSummary } from '@shared/types'
import { api, errorMessage } from '@renderer/lib/api'
import { ClientsTable } from './ClientsTable'

interface Props {
  /** Меняется, когда клиенты могли измениться, — список перечитывается. */
  refreshKey: number
  onPick: (client: ClientSummary) => void
}

/** Все клиенты мастерской — недавние сверху. */
export function ClientsBoard({ refreshKey, onPick }: Props) {
  // null, пока список не загрузился, — чтобы не мигнуло «клиентов нет».
  const [rows, setRows] = useState<ClientSummary[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async (): Promise<void> => {
    try {
      setRows(await api.listClients())
      setLoadError(null)
    } catch (err) {
      setRows([])
      setLoadError(errorMessage(err))
    }
  }, [])

  // Обновление — сначала стираем прежний список, потом грузим новый.
  useEffect(() => {
    setRows(null)
    void load()
  }, [load, refreshKey])

  const count = rows?.length ?? 0

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
      <Box sx={{ px: 2.5, py: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Typography variant="h6">Клиенты</Typography>
        <Typography variant="body2" color="text.secondary">
          {count > 0
            ? `${count} ${plural(count, ['клиент', 'клиента', 'клиентов'])} — кто обращался недавно, те сверху`
            : 'Клиент добавляется автоматически при первом заказе или заявке на ремонт.'}
        </Typography>
      </Box>

      {loadError && (
        <Alert
          severity="error"
          sx={{ m: 2 }}
          action={
            <Button color="inherit" size="small" onClick={() => void load()}>
              Повторить
            </Button>
          }
        >
          {loadError}
        </Alert>
      )}

      {rows === null ? (
        <Stack sx={{ alignItems: 'center', py: 8 }}>
          <CircularProgress size={26} />
        </Stack>
      ) : (
        <ClientsTable rows={rows} onPick={onPick} />
      )}
    </Paper>
  )
}
