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
import { printableTitle } from '@shared/format'
import type { Order, PrintableKind, Repair } from '@shared/types'
import { errorMessage } from '@renderer/lib/api'
import { OrderDocument } from './OrderDocument'
import { RepairDocument } from './RepairDocument'

interface Notice {
  severity: 'success' | 'error'
  text: string
}

/** Загруженный документ вместе с его видом. */
type Loaded = { kind: 'order'; order: Order } | { kind: 'repair'; repair: Repair }

/** Заголовок окна, пока документ не загрузился. */
const LOADING_TITLE: Record<PrintableKind, string> = { order: 'Печать заказа', repair: 'Печать заявки' }

/** Что написать, когда документ ушёл на принтер. */
const PRINTED_NOTICE: Record<PrintableKind, string> = {
  order: 'Заказ отправлен на печать',
  repair: 'Заявка отправлена на печать'
}

/** Что печатать — из адреса страницы. Без явного вида считается заказ. */
function readTarget(): { kind: PrintableKind; id: number } {
  const params = new URLSearchParams(window.location.search)
  return { kind: params.get('kind') === 'repair' ? 'repair' : 'order', id: Number(params.get('id')) }
}

/** Окно печати: документ — заказ или заявка на ремонт — и действия с ним: напечатать или сохранить в PDF. */
export function PrintApp() {
  const [target] = useState(readTarget)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState<'print' | 'pdf' | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => {
    if (!window.printApi) {
      setProblem('Печать доступна только из приложения')
      return
    }
    let cancelled = false
    const request =
      target.kind === 'repair'
        ? window.printApi.getRepair(target.id).then((repair): Loaded => ({ kind: 'repair', repair }))
        : window.printApi.getOrder(target.id).then((order): Loaded => ({ kind: 'order', order }))
    request
      .then((result) => {
        if (!cancelled) setLoaded(result)
      })
      .catch((err: unknown) => {
        if (!cancelled) setProblem(errorMessage(err))
      })
    return () => {
      cancelled = true
    }
  }, [target])

  // Заголовок страницы попадает в колонтитул, если он включён в системном диалоге печати.
  const title = loaded ? printableTitle(target.kind, loaded.kind === 'order' ? loaded.order.id : loaded.repair.id) : LOADING_TITLE[target.kind]
  useEffect(() => {
    document.title = title
  }, [title])

  const run = useCallback(
    async (action: 'print' | 'pdf'): Promise<void> => {
      if (!window.printApi) return
      setBusy(action)
      setNotice(null)
      try {
        if (action === 'print') {
          const outcome = await window.printApi.print()
          if (outcome.status === 'printed') setNotice({ severity: 'success', text: PRINTED_NOTICE[target.kind] })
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
    },
    [target.kind]
  )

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
            {title}
          </Typography>
          <Button startIcon={<PictureAsPdfIcon />} onClick={() => void run('pdf')} disabled={!loaded || busy !== null}>
            Сохранить PDF…
          </Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            onClick={() => void run('print')}
            disabled={!loaded || busy !== null}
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
        {loaded === null && !problem && (
          <Stack sx={{ alignItems: 'center', py: 12 }}>
            <CircularProgress size={26} />
          </Stack>
        )}
        {loaded?.kind === 'order' && <OrderDocument order={loaded.order} />}
        {loaded?.kind === 'repair' && <RepairDocument repair={loaded.repair} />}
      </Box>
    </Box>
  )
}
