import { useCallback, useEffect, useState } from 'react'
import CloseIcon from '@mui/icons-material/Close'
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf'
import PrintIcon from '@mui/icons-material/Print'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import type { Order } from '@shared/types'
import { errorMessage } from '@renderer/lib/api'
import { OrderDocument } from './OrderDocument'

interface Notice {
  severity: 'success' | 'error'
  text: string
}

/** Окно печати: документ заказа и действия с ним — напечатать или сохранить в PDF. */
export function PrintApp() {
  const [order, setOrder] = useState<Order | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState<'print' | 'pdf' | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => {
    if (!window.printApi) {
      setProblem('Печать доступна только из приложения')
      return
    }
    const id = Number(new URLSearchParams(window.location.search).get('id'))
    let cancelled = false
    window.printApi
      .getOrder(id)
      .then((loaded) => {
        if (!cancelled) setOrder(loaded)
      })
      .catch((err: unknown) => {
        if (!cancelled) setProblem(errorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Заголовок страницы попадает в колонтитул, если он включён в системном диалоге печати.
  useEffect(() => {
    document.title = order ? `Заказ № ${order.id}` : 'Печать заказа'
  }, [order])

  const run = useCallback(async (action: 'print' | 'pdf'): Promise<void> => {
    if (!window.printApi) return
    setBusy(action)
    setNotice(null)
    try {
      if (action === 'print') {
        const outcome = await window.printApi.print()
        if (outcome.status === 'printed') setNotice({ severity: 'success', text: 'Заказ отправлен на печать' })
        else if (outcome.status === 'failed') setNotice({ severity: 'error', text: outcome.error })
      } else {
        const outcome = await window.printApi.savePdf()
        if (outcome.status === 'saved') setNotice({ severity: 'success', text: `Сохранено: ${outcome.filePath}` })
        else if (outcome.status === 'failed') setNotice({ severity: 'error', text: outcome.error })
      }
    } catch (err) {
      setNotice({ severity: 'error', text: errorMessage(err) })
    } finally {
      setBusy(null)
    }
  }, [])

  // Ctrl/Cmd+P — печать.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'p') {
        event.preventDefault()
        void run('print')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [run])

  return (
    <Box className="print-app">
      <Box
        className="print-toolbar"
        component="header"
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 2,
          bgcolor: 'background.paper',
          borderBottom: 1,
          borderColor: 'divider',
          px: 2.5,
          py: 1.5
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Typography variant="subtitle1" noWrap sx={{ mr: 'auto' }}>
            {order ? `Заказ № ${order.id}` : 'Печать заказа'}
          </Typography>
          <Button startIcon={<PictureAsPdfIcon />} onClick={() => void run('pdf')} disabled={!order || busy !== null}>
            Сохранить PDF…
          </Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            onClick={() => void run('print')}
            disabled={!order || busy !== null}
          >
            Печать…
          </Button>
          {window.printApi && (
            <IconButton onClick={() => window.printApi?.close()} aria-label="Закрыть окно печати">
              <CloseIcon />
            </IconButton>
          )}
        </Stack>
        {notice && (
          <Alert severity={notice.severity} onClose={() => setNotice(null)} sx={{ mt: 1.25 }}>
            {notice.text}
          </Alert>
        )}
      </Box>

      <Box className="print-sheet">
        {problem && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {problem}
          </Alert>
        )}
        {order === null && !problem && (
          <Stack sx={{ alignItems: 'center', py: 12 }}>
            <CircularProgress size={26} />
          </Stack>
        )}
        {order && <OrderDocument order={order} />}
      </Box>
    </Box>
  )
}
