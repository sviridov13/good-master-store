import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AddIcon from '@mui/icons-material/Add'
import DirectionsCarIcon from '@mui/icons-material/DirectionsCar'
import HomeIcon from '@mui/icons-material/Home'
import InventoryIcon from '@mui/icons-material/Inventory2'
import { useMediaQuery } from '@mui/material'
import Alert from '@mui/material/Alert'
import AppBar from '@mui/material/AppBar'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import CssBaseline from '@mui/material/CssBaseline'
import Paper from '@mui/material/Paper'
import Snackbar from '@mui/material/Snackbar'
import Stack from '@mui/material/Stack'
import { ThemeProvider } from '@mui/material/styles'
import Toolbar from '@mui/material/Toolbar'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { formatPhone, isValidPhone, normalizePhone, plural, STATUS_ORDER, STATUS_SHORT_LABELS } from '@shared/format'
import type { Client, Order, OrderStatus, OrderSummary } from '@shared/types'
import { ClientCard } from './components/ClientCard'
import { ClientSearch } from './components/ClientSearch'
import type { ClientSearchHandle } from './components/ClientSearch'
import { ConfirmDialog } from './components/ConfirmDialog'
import { ErrorBoundary } from './components/ErrorBoundary'
import { OrderCard } from './components/OrderCard'
import { OrderDialog } from './components/OrderDialog'
import type { OrderDialogRequest } from './components/OrderDialog'
import { RecentOrders } from './components/RecentOrders'
import { StockPage } from './components/StockPage'
import { api, errorMessage } from './lib/api'
import { buildTheme } from './theme'

type StatusFilter = OrderStatus | 'all'

/** Экран в основной области: главная (с карточкой клиента или без) и раздел «Склад». */
type Screen = 'home' | 'stock'

interface Notice {
  severity: 'success' | 'error'
  text: string
  key: number
}

export default function App() {
  const prefersDark = useMediaQuery('(prefers-color-scheme: dark)')
  const theme = useMemo(() => buildTheme(prefersDark ? 'dark' : 'light'), [prefersDark])

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <ErrorBoundary>
        <Workbench />
      </ErrorBoundary>
    </ThemeProvider>
  )
}

let editorRequestSeq = 0

function Workbench() {
  const [screen, setScreen] = useState<Screen>('home')
  const [client, setClient] = useState<Client | null>(null)
  const [orders, setOrders] = useState<Order[]>([])
  const [recent, setRecent] = useState<OrderSummary[]>([])
  const [notFoundPhone, setNotFoundPhone] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [query, setQuery] = useState('')
  const [editorRequest, setEditorRequest] = useState<OrderDialogRequest | null>(null)
  const [deleting, setDeleting] = useState<Order | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const searchRef = useRef<ClientSearchHandle>(null)
  // Счётчик «навигаций»: если пользователь ушёл с экрана, пока грузился клиент, ответ игнорируется.
  const navigation = useRef(0)

  const notify = useCallback((severity: Notice['severity'], text: string) => {
    setNotice({ severity, text, key: Date.now() })
  }, [])
  const showError = useCallback(
    (err: unknown) => notify('error', errorMessage(err)),
    [notify]
  )

  const refreshRecent = useCallback(() => {
    api
      .recentOrders()
      .then(setRecent)
      .catch(showError)
  }, [showError])

  useEffect(() => {
    refreshRecent()
  }, [refreshRecent])

  const openClient = useCallback(
    async (phone: string) => {
      const current = ++navigation.current
      try {
        const [found, list] = await Promise.all([api.getClient(phone), api.listOrders(phone)])
        if (current !== navigation.current) return
        setScreen('home')
        setClient(found)
        setOrders(list)
        setStatusFilter('all')
        setNotFoundPhone(null)
      } catch (err) {
        if (current === navigation.current) showError(err)
      }
    },
    [showError]
  )

  const resetWorkArea = useCallback((): void => {
    navigation.current++
    setClient(null)
    setOrders([])
    setNotFoundPhone(null)
    setStatusFilter('all')
    setQuery('')
  }, [])

  // Возврат на стартовый экран: тот же вид, что сразу после запуска приложения.
  const goHome = useCallback(() => {
    resetWorkArea()
    setScreen('home')
    refreshRecent()
  }, [refreshRecent, resetWorkArea])

  // Раздел «Склад» — отдельный экран; карточка клиента и поиск закрываются, как и при возврате на главную.
  const openStock = useCallback(() => {
    resetWorkArea()
    setScreen('stock')
  }, [resetWorkArea])

  // Enter в поиске с текстом, который не выбрали из подсказок: трактуем как номер телефона.
  const handleSearchSubmit = useCallback(
    async (raw: string) => {
      const phone = normalizePhone(raw)
      if (!isValidPhone(phone)) {
        notify('error', 'Введите номер телефона клиента')
        return
      }
      const current = ++navigation.current
      try {
        const found = await api.getClient(phone)
        if (current !== navigation.current) return
        if (found) {
          await openClient(phone)
          return
        }
        setClient(null)
        setOrders([])
        setNotFoundPhone(phone)
        setScreen('home')
      } catch (err) {
        if (current === navigation.current) showError(err)
      }
    },
    [notify, openClient, showError]
  )

  const openEditor = useCallback((request: Omit<OrderDialogRequest, 'key'>) => {
    setEditorRequest({ ...request, key: ++editorRequestSeq })
  }, [])

  // Новый заказ по умолчанию — для клиента, который сейчас открыт или искался.
  const openNewOrder = useCallback(
    (phone?: string) => {
      openEditor({ phone: phone ?? (client ? formatPhone(client.phone) : '') })
    },
    [client, openEditor]
  )

  const handleSaved = async (saved: Order, created: boolean): Promise<void> => {
    setEditorRequest(null)
    notify('success', created ? `Заказ № ${saved.id} создан` : `Заказ № ${saved.id} обновлён`)
    if (client) {
      await openClient(client.phone)
    } else if (saved.clientPhone === notFoundPhone) {
      await openClient(saved.clientPhone)
    } else {
      refreshRecent()
    }
  }

  const handleStatusChange = async (order: Order, status: OrderStatus): Promise<void> => {
    try {
      const updated = await api.setOrderStatus(order.id, status)
      setOrders((list) => list.map((item) => (item.id === updated.id ? updated : item)))
      notify('success', `Заказ № ${order.id}: статус «${STATUS_SHORT_LABELS[status]}»`)
    } catch (err) {
      showError(err)
    }
  }

  // Открывает отдельное окно с документом заказа — оттуда его печатают или сохраняют в PDF.
  const handlePrint = async (order: Order): Promise<void> => {
    try {
      await api.printOrder(order.id)
    } catch (err) {
      showError(err)
    }
  }

  const confirmDelete = async (): Promise<void> => {
    if (!deleting) return
    const id = deleting.id
    setDeleting(null)
    try {
      await api.deleteOrder(id)
      setOrders((list) => list.filter((item) => item.id !== id))
      setRecent((list) => list.filter((item) => item.id !== id))
      if (client) {
        const updated = await api.getClient(client.phone)
        if (updated) setClient(updated)
      }
      notify('success', `Заказ № ${id} удалён`)
    } catch (err) {
      showError(err)
    }
  }

  // Ctrl/Cmd+K — поиск, Ctrl/Cmd+N — новый заказ.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
      } else if (key === 'n' && !editorRequest) {
        event.preventDefault()
        openNewOrder()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editorRequest, openNewOrder])

  const statusCounts = useMemo(() => {
    const counts = new Map<OrderStatus, number>()
    for (const order of orders) counts.set(order.status, (counts.get(order.status) ?? 0) + 1)
    return counts
  }, [orders])

  const visibleOrders = statusFilter === 'all' ? orders : orders.filter((order) => order.status === statusFilter)
  const atStock = screen === 'stock'
  const atHome = screen === 'home' && client === null && notFoundPhone === null && query.trim() === ''

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppBar position="sticky" color="transparent" elevation={0} sx={{ bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
        <Toolbar sx={{ gap: 2, py: 1 }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flexShrink: 0 }}>
            <DirectionsCarIcon color="primary" sx={{ fontSize: 28 }} />
            <Typography variant="h6" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
              Заказы запчастей
            </Typography>
          </Stack>
          <Button
            color="inherit"
            startIcon={<HomeIcon />}
            onClick={goHome}
            disabled={atHome}
            sx={{ flexShrink: 0, color: 'text.secondary' }}
          >
            Главная
          </Button>
          <Button
            color="inherit"
            startIcon={<InventoryIcon />}
            onClick={openStock}
            aria-current={atStock ? 'page' : undefined}
            sx={{
              flexShrink: 0,
              color: atStock ? 'text.primary' : 'text.secondary',
              ...(atStock && { bgcolor: 'action.selected', '&:hover': { bgcolor: 'action.selected' } })
            }}
          >
            Склад
          </Button>
          <Box sx={{ flexGrow: 1, display: 'flex', justifyContent: 'center', minWidth: 0 }}>
            <ClientSearch
              ref={searchRef}
              query={query}
              onQueryChange={setQuery}
              onSelect={(found) => void openClient(found.phone)}
              onSubmit={(raw) => void handleSearchSubmit(raw)}
            />
          </Box>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => openNewOrder()}
            sx={{ flexShrink: 0 }}
          >
            Новый заказ
          </Button>
        </Toolbar>
      </AppBar>

      <Container maxWidth="lg" component="main" sx={{ py: 3, flexGrow: 1 }}>
        {screen === 'stock' ? (
          <StockPage onNotify={notify} />
        ) : client ? (
          <Stack spacing={2.5}>
            <ClientCard
              client={client}
              onNewOrder={() => openNewOrder(formatPhone(client.phone))}
              onNotify={notify}
            />

            <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
              <Typography variant="subtitle2" color="text.secondary">
                {client.orderCount > 0
                  ? `${client.orderCount} ${plural(client.orderCount, ['заказ', 'заказа', 'заказов'])}`
                  : 'Заказов пока нет'}
              </Typography>
              {client.orderCount > 0 && (
                <ToggleButtonGroup
                  exclusive
                  size="small"
                  value={statusFilter}
                  onChange={(_event, value: StatusFilter | null) => {
                    if (value) setStatusFilter(value)
                  }}
                >
                  <ToggleButton value="all">Все</ToggleButton>
                  {STATUS_ORDER.filter((status) => (statusCounts.get(status) ?? 0) > 0).map((status) => (
                    <ToggleButton key={status} value={status}>
                      {STATUS_SHORT_LABELS[status]} · {statusCounts.get(status)}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              )}
            </Stack>

            {visibleOrders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                onEdit={(target) => openEditor({ order: target })}
                onDelete={setDeleting}
                onStatusChange={(order, status) => void handleStatusChange(order, status)}
                onPrint={(order) => void handlePrint(order)}
              />
            ))}
          </Stack>
        ) : (
          <Home
            recent={recent}
            notFoundPhone={notFoundPhone}
            onPick={(row) => void openClient(row.clientPhone)}
            onNewOrder={openNewOrder}
          />
        )}
      </Container>

      <OrderDialog request={editorRequest} onClose={() => setEditorRequest(null)} onSaved={(saved, created) => void handleSaved(saved, created)} />

      <ConfirmDialog
        open={deleting !== null}
        title={`Удалить заказ № ${deleting?.id}?`}
        text="Заказ и его состав будут удалены без возможности восстановления. Клиент и автомобиль останутся в базе."
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />

      <Snackbar
        key={notice?.key}
        open={notice !== null}
        autoHideDuration={3500}
        onClose={() => setNotice(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={notice?.severity ?? 'info'} variant="filled" onClose={() => setNotice(null)} sx={{ minWidth: 260 }}>
          {notice?.text}
        </Alert>
      </Snackbar>
    </Box>
  )
}

interface HomeProps {
  recent: OrderSummary[]
  notFoundPhone: string | null
  onPick: (row: OrderSummary) => void
  onNewOrder: (phone?: string) => void
}

function Home({ recent, notFoundPhone, onPick, onNewOrder }: HomeProps) {
  return (
    <Stack spacing={2.5}>
      {notFoundPhone && (
        <Alert
          severity="info"
          variant="outlined"
          action={
            <Button color="inherit" size="small" onClick={() => onNewOrder(formatPhone(notFoundPhone))}>
              Создать заказ
            </Button>
          }
        >
          Клиент с номером {formatPhone(notFoundPhone)} ещё не сохранён. Создайте первый заказ — клиент
          добавится автоматически.
        </Alert>
      )}
      <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
        <Box sx={{ px: 2.5, py: 2, borderBottom: 1, borderColor: 'divider' }}>
          <Typography variant="h6">Последние заказы</Typography>
          <Typography variant="body2" color="text.secondary">
            Найдите клиента по номеру телефона в строке сверху или выберите заказ из списка.
          </Typography>
        </Box>
        <RecentOrders rows={recent} onPick={onPick} onNewOrder={() => onNewOrder()} />
      </Paper>
    </Stack>
  )
}
