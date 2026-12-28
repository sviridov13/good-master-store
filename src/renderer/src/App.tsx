import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import AddIcon from '@mui/icons-material/Add'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CloudUploadOutlined from '@mui/icons-material/CloudUploadOutlined'
import HandymanIcon from '@mui/icons-material/Handyman'
import HomeIcon from '@mui/icons-material/Home'
import InventoryIcon from '@mui/icons-material/Inventory2'
import PeopleAltOutlined from '@mui/icons-material/PeopleAltOutlined'
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart'
import { useMediaQuery } from '@mui/material'
import Alert from '@mui/material/Alert'
import AppBar from '@mui/material/AppBar'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import CssBaseline from '@mui/material/CssBaseline'
import IconButton from '@mui/material/IconButton'
import Snackbar from '@mui/material/Snackbar'
import Stack from '@mui/material/Stack'
import { ThemeProvider } from '@mui/material/styles'
import Toolbar from '@mui/material/Toolbar'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import {
  formatPhone,
  isValidPhone,
  normalizePhone,
  REPAIR_STATUS_LABELS,
  REPAIR_URGENCY_LABELS,
  STATUS_SHORT_LABELS
} from '@shared/format'
import type { Client, Order, OrderStatus, Repair, RepairPatch, RepairStatus, RepairUrgency } from '@shared/types'
import { BackupDialog } from './components/BackupDialog'
import { BrandBanner } from './components/BrandBanner'
import { BrandMark } from './components/BrandMark'
import { ClientCard } from './components/ClientCard'
import { ClientOrders } from './components/ClientOrders'
import { ClientRepairs } from './components/ClientRepairs'
import { ClientSearch } from './components/ClientSearch'
import type { ClientSearchHandle } from './components/ClientSearch'
import { ClientsBoard } from './components/ClientsBoard'
import { ConfirmDialog } from './components/ConfirmDialog'
import { ErrorBoundary } from './components/ErrorBoundary'
import { FeatureList } from './components/FeatureList'
import { OrderDialog } from './components/OrderDialog'
import type { OrderDialogRequest } from './components/OrderDialog'
import { OrdersBoard } from './components/OrdersBoard'
import { RepairDialog } from './components/RepairDialog'
import type { RepairDialogRequest } from './components/RepairDialog'
import { RepairsBoard } from './components/RepairsBoard'
import { SectionCards } from './components/SectionCards'
import { StockPage } from './components/StockPage'
import { api, errorMessage } from './lib/api'
import { buildTheme } from './theme'

/** Экран в основной области: главная с разделами, «Заказ запчастей», «Склад», «Заявки на ремонт» и «Клиенты». */
type Screen = 'home' | 'orders' | 'stock' | 'repairs' | 'clients'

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
let repairEditorSeq = 0

function Workbench() {
  const [screen, setScreen] = useState<Screen>('home')
  const [client, setClient] = useState<Client | null>(null)
  const [orders, setOrders] = useState<Order[]>([])
  const [notFoundPhone, setNotFoundPhone] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [editorRequest, setEditorRequest] = useState<OrderDialogRequest | null>(null)
  const [deleting, setDeleting] = useState<Order | null>(null)
  const [repairEditor, setRepairEditor] = useState<RepairDialogRequest | null>(null)
  const [removingRepair, setRemovingRepair] = useState<Repair | null>(null)
  const [backupOpen, setBackupOpen] = useState(false)
  // Счётчик изменений заказов и заявок: по нему списки понимают, что пора перечитаться.
  const [dataVersion, setDataVersion] = useState(0)
  const [notice, setNotice] = useState<Notice | null>(null)
  const searchRef = useRef<ClientSearchHandle>(null)
  // Счётчик «навигаций»: если пользователь ушёл с экрана, пока грузился клиент, ответ игнорируется.
  const navigation = useRef(0)
  // Ctrl+K нажали с другого экрана: фокус поставим, когда поиск уже появится.
  const focusSearchOnOpen = useRef(false)

  const notify = useCallback((severity: Notice['severity'], text: string) => {
    setNotice({ severity, text, key: Date.now() })
  }, [])
  const showError = useCallback(
    (err: unknown) => notify('error', errorMessage(err)),
    [notify]
  )

  // Резервная копия по расписанию: при запуске, если она включена и последняя старше суток.
  // Сам main-процесс решает, нужна ли копия, и не даёт запустить вторую, поэтому результат
  // показываем без отмены: строгий режим React в разработке выполняет эффект дважды.
  useEffect(() => {
    api
      .runAutoBackup()
      .then((result) => {
        if (result) notify('success', `Резервная копия на Яндекс Диске: ${result.name}`)
      })
      .catch((err: unknown) => notify('error', `Резервная копия не создана: ${errorMessage(err)}`))
  }, [notify])

  const resetWorkArea = useCallback((): void => {
    navigation.current++
    setClient(null)
    setOrders([])
    setNotFoundPhone(null)
    setQuery('')
  }, [])

  // Открывает карточку клиента в том разделе, где его выбрали: заказы, заявки или клиенты.
  const openClient = useCallback(
    async (phone: string) => {
      const current = ++navigation.current
      try {
        const [found, list] = await Promise.all([api.getClient(phone), api.listOrders(phone)])
        if (current !== navigation.current) return
        setClient(found)
        setOrders(list)
        setNotFoundPhone(null)
      } catch (err) {
        if (current === navigation.current) showError(err)
      }
    },
    [showError]
  )

  // Возврат на главный экран: тот же вид, что сразу после запуска приложения.
  const goHome = useCallback(() => {
    resetWorkArea()
    setScreen('home')
  }, [resetWorkArea])

  // Переход в раздел: карточка клиента и поиск закрываются, как и при возврате на главную.
  const openScreen = useCallback(
    (next: Screen): void => {
      resetWorkArea()
      setScreen(next)
    },
    [resetWorkArea]
  )

  // Очистили поиск — закрываем карточку клиента, в разделе снова список.
  const handleQueryChange = useCallback(
    (value: string): void => {
      setQuery(value)
      if (value === '') resetWorkArea()
    },
    [resetWorkArea]
  )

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
      } catch (err) {
        if (current === navigation.current) showError(err)
      }
    },
    [notify, openClient, showError]
  )

  const openEditor = useCallback((request: Omit<OrderDialogRequest, 'key'>) => {
    setEditorRequest({ ...request, key: ++editorRequestSeq })
  }, [])

  // Клик по заказу в списке открывает форму редактирования. В списке заказ краткий — целиком читаем из базы.
  const openOrderFromList = useCallback(
    async (id: number): Promise<void> => {
      try {
        const order = await api.getOrder(id)
        if (!order) {
          notify('error', `Заказ № ${id} не найден — возможно, его уже удалили`)
          // Список устарел — перечитываем.
          setDataVersion((value) => value + 1)
          return
        }
        openEditor({ order })
      } catch (err) {
        showError(err)
      }
    },
    [notify, openEditor, showError]
  )

  // Новый заказ по умолчанию — для клиента, который сейчас открыт или искался.
  const openNewOrder = useCallback(
    (phone?: string) => {
      openEditor({ phone: phone ?? (client ? formatPhone(client.phone) : '') })
    },
    [client, openEditor]
  )

  const openNewRepair = useCallback(
    (phone?: string) => {
      setRepairEditor({ key: ++repairEditorSeq, phone: phone ?? (client ? formatPhone(client.phone) : '') })
    },
    [client]
  )

  const handleSaved = async (saved: Order, created: boolean): Promise<void> => {
    setEditorRequest(null)
    notify('success', created ? `Заказ № ${saved.id} создан` : `Заказ № ${saved.id} обновлён`)
    // Списки заказов и клиентов могли измениться.
    setDataVersion((value) => value + 1)
    // Клиент открыт — обновляем его карточку; если заказ создали для клиента, которого только что
    // искали и не нашли, открываем его карточку.
    if (client) await openClient(client.phone)
    else if (saved.clientPhone === notFoundPhone) await openClient(saved.clientPhone)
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
  // Окно печати берёт заказ из базы по номеру, поэтому хватит и строки списка — целиком заказ не нужен.
  const handlePrint = async (order: Pick<Order, 'id'>): Promise<void> => {
    try {
      await api.printOrder(order.id)
    } catch (err) {
      showError(err)
    }
  }

  // То же для заявки на ремонт: в документе нет статуса и срочности — только клиент, техника и работы.
  const handlePrintRepair = async (repair: Pick<Repair, 'id'>): Promise<void> => {
    try {
      await api.printRepair(repair.id)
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
      setDataVersion((value) => value + 1)
      if (client) {
        const updated = await api.getClient(client.phone)
        if (updated) setClient(updated)
      }
      notify('success', `Заказ № ${id} удалён`)
    } catch (err) {
      showError(err)
    }
  }

  const handleRepairSaved = async (saved: Repair, created: boolean): Promise<void> => {
    setRepairEditor(null)
    notify('success', created ? `Заявка № ${saved.id} на ремонт создана` : `Заявка № ${saved.id} обновлена`)
    // Списки заявок и клиентов могли измениться.
    setDataVersion((value) => value + 1)
    // В форме заявки могли исправить имя клиента.
    if (client) {
      const updated = await api.getClient(client.phone)
      if (updated) setClient(updated)
    }
  }

  // Статус и срочность меняют прямо в карточке заявки — как статус заказа.
  const handleRepairPatch = async (repair: Repair, patch: RepairPatch, change: string): Promise<void> => {
    try {
      await api.updateRepair(repair.id, patch)
      setDataVersion((value) => value + 1)
      notify('success', `Заявка № ${repair.id}: ${change}`)
    } catch (err) {
      showError(err)
    }
  }

  const confirmRemoveRepair = async (): Promise<void> => {
    if (!removingRepair) return
    const id = removingRepair.id
    setRemovingRepair(null)
    try {
      await api.deleteRepair(id)
      setDataVersion((value) => value + 1)
      notify('success', `Заявка № ${id} удалена`)
    } catch (err) {
      showError(err)
    }
  }

  // Ctrl/Cmd+K — поиск клиента (на экране заказов), Ctrl/Cmd+N — новый заказ.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'k') {
        event.preventDefault()
        if (screen === 'orders') {
          searchRef.current?.focus()
        } else {
          focusSearchOnOpen.current = true
          openScreen('orders')
        }
      } else if (key === 'n' && !editorRequest) {
        event.preventDefault()
        openNewOrder()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editorRequest, openNewOrder, openScreen, screen])

  useEffect(() => {
    if (screen === 'orders' && focusSearchOnOpen.current) {
      focusSearchOnOpen.current = false
      searchRef.current?.focus()
    }
  }, [screen])

  const atHome = screen === 'home'
  const clientOpen = client !== null
  const orderActions = {
    onNewOrder: () => openNewOrder(client ? formatPhone(client.phone) : ''),
    onEdit: (order: Order) => openEditor({ order }),
    onDelete: setDeleting,
    onStatusChange: (order: Order, status: OrderStatus) => void handleStatusChange(order, status),
    onPrint: (order: Order) => void handlePrint(order)
  }
  const repairActions = {
    onEdit: (repair: Repair) => setRepairEditor({ key: ++repairEditorSeq, repair }),
    onDelete: setRemovingRepair,
    onStatusChange: (repair: Repair, status: RepairStatus) =>
      void handleRepairPatch(repair, { status }, `статус «${REPAIR_STATUS_LABELS[status]}»`),
    onUrgencyChange: (repair: Repair, urgency: RepairUrgency) =>
      void handleRepairPatch(repair, { urgency }, `срочность «${REPAIR_URGENCY_LABELS[urgency]}»`),
    onPrint: (repair: Repair) => void handlePrintRepair(repair)
  }
  const clientCard = client && <ClientCard client={client} onNotify={notify} />
  // Поле поиска общее для разделов «Заказы», «Заявки» и «Клиенты».
  const searchField = (
    <ClientSearch
      ref={searchRef}
      query={query}
      onQueryChange={handleQueryChange}
      onSelect={(found) => void openClient(found.phone)}
      onSubmit={(raw) => void handleSearchSubmit(raw)}
      size="medium"
      maxWidth={640}
    />
  )

  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <AppBar position="sticky" color="transparent" elevation={0} sx={{ bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
        {/* На узком окне промежутки меньше: пять кнопок разделов должны помещаться в строку при минимальной ширине. */}
        <Toolbar sx={{ gap: { xs: 1.5, lg: 2 }, py: 1 }}>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flexShrink: 0 }}>
            <BrandMark />
            <Typography variant="h6" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
              Хороший мастер
            </Typography>
          </Stack>
          <HeaderNavButton icon={<HomeIcon />} label="Главная" onClick={goHome} disabled={atHome} />
          <HeaderNavButton
            icon={<ShoppingCartIcon />}
            label="Заказы"
            active={screen === 'orders'}
            onClick={() => openScreen('orders')}
          />
          <HeaderNavButton
            icon={<InventoryIcon />}
            label="Склад"
            active={screen === 'stock'}
            onClick={() => openScreen('stock')}
          />
          <HeaderNavButton
            icon={<HandymanIcon />}
            label="Заявки"
            active={screen === 'repairs'}
            onClick={() => openScreen('repairs')}
          />
          <HeaderNavButton
            icon={<PeopleAltOutlined />}
            label="Клиенты"
            active={screen === 'clients'}
            onClick={() => openScreen('clients')}
          />
          <Box sx={{ flexGrow: 1 }} />
          <Tooltip title="Резервное копирование">
            <IconButton onClick={() => setBackupOpen(true)} aria-label="Резервное копирование" sx={{ p: 0.75 }}>
              <CloudUploadOutlined />
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      <Container
        maxWidth="lg"
        component="main"
        sx={{ py: 3, flexGrow: 1, display: 'flex', flexDirection: 'column' }}
      >
        {screen === 'home' && (
          // Сверху вниз: эмблема, разделы и перечень возможностей из README — страница прокручивается.
          <Stack spacing={3}>
            <BrandBanner />
            <SectionCards
              onOpenOrders={() => openScreen('orders')}
              onOpenStock={() => openScreen('stock')}
              onOpenRepairs={() => openScreen('repairs')}
              onOpenClients={() => openScreen('clients')}
            />
            <FeatureList />
          </Stack>
        )}

        {screen === 'orders' && (
          <Stack spacing={2.5}>
            <ScreenToolbar search={searchField} backLabel="К списку заказов" clientOpen={clientOpen} onBack={resetWorkArea} />
            {client ? (
              <>
                {clientCard}
                {/* Заказы клиента — и только они: заявки на ремонт показываются в разделах «Заявки» и «Клиенты». */}
                <ClientOrders key={client.phone} orders={orders} {...orderActions} />
              </>
            ) : (
              <>
                {notFoundPhone && (
                  <NotFoundAlert
                    phone={notFoundPhone}
                    hint="Создайте первый заказ — клиент добавится автоматически."
                    actionLabel="Создать заказ"
                    onAction={() => openNewOrder(formatPhone(notFoundPhone))}
                  />
                )}
                <OrdersBoard
                  refreshKey={dataVersion}
                  onPick={(row) => void openOrderFromList(row.id)}
                  onPrint={(row) => void handlePrint(row)}
                  // Без обёртки кнопка пустого списка передавала бы клик мыши туда, где ждут телефон.
                  onNewOrder={() => openNewOrder()}
                />
              </>
            )}
          </Stack>
        )}

        {screen === 'repairs' && (
          <Stack spacing={2.5}>
            <ScreenToolbar search={searchField} backLabel="К списку заявок" clientOpen={clientOpen} onBack={resetWorkArea}>
              <Button variant="contained" startIcon={<AddIcon />} onClick={() => openNewRepair()} sx={{ flexShrink: 0 }}>
                Новая заявка
              </Button>
            </ScreenToolbar>
            {client ? (
              <>
                {clientCard}
                <ClientRepairs
                  key={client.phone}
                  clientPhone={client.phone}
                  refreshKey={dataVersion}
                  onNewRepair={() => openNewRepair()}
                  {...repairActions}
                />
              </>
            ) : (
              <>
                {notFoundPhone && (
                  <NotFoundAlert
                    phone={notFoundPhone}
                    hint="Создайте заявку на ремонт — клиент добавится автоматически."
                    actionLabel="Новая заявка"
                    onAction={() => openNewRepair(formatPhone(notFoundPhone))}
                  />
                )}
                {/* Клик по заявке в списке открывает её форму — как клик по заказу в разделе «Заказы». */}
                <RepairsBoard
                  refreshKey={dataVersion}
                  onPick={(repair) => setRepairEditor({ key: ++repairEditorSeq, repair })}
                  onPrint={(repair) => void handlePrintRepair(repair)}
                  onNewRepair={() => openNewRepair()}
                />
              </>
            )}
          </Stack>
        )}

        {screen === 'clients' && (
          <Stack spacing={2.5}>
            <ScreenToolbar search={searchField} backLabel="К списку клиентов" clientOpen={clientOpen} onBack={resetWorkArea} />
            {client ? (
              <>
                {clientCard}
                <ClientOrders key={client.phone} heading="Заказы" orders={orders} {...orderActions} />
                <ClientRepairs
                  key={`${client.phone}-repairs`}
                  heading="Заявки на ремонт"
                  clientPhone={client.phone}
                  refreshKey={dataVersion}
                  onNewRepair={() => openNewRepair()}
                  {...repairActions}
                />
              </>
            ) : (
              <>
                {notFoundPhone && (
                  <NotFoundAlert
                    phone={notFoundPhone}
                    hint="Он добавится автоматически при первом заказе или заявке."
                  />
                )}
                <ClientsBoard refreshKey={dataVersion} onPick={(row) => void openClient(row.phone)} />
              </>
            )}
          </Stack>
        )}

        {screen === 'stock' && <StockPage onNotify={notify} />}
      </Container>

      <OrderDialog
        request={editorRequest}
        onClose={() => setEditorRequest(null)}
        onSaved={(saved, created) => void handleSaved(saved, created)}
        onPrint={(order) => void handlePrint(order)}
      />

      {repairEditor && (
        <RepairDialog
          key={repairEditor.key}
          request={repairEditor}
          onClose={() => setRepairEditor(null)}
          onSaved={(saved, created) => void handleRepairSaved(saved, created)}
          onPrint={(repair) => void handlePrintRepair(repair)}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={`Удалить заказ № ${deleting?.id}?`}
        text="Заказ и его состав будут удалены без возможности восстановления. Клиент и автомобиль останутся в базе."
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />

      <ConfirmDialog
        open={removingRepair !== null}
        title={`Удалить заявку № ${removingRepair?.id}?`}
        text="Заявка на ремонт будет удалена без возможности восстановления. Клиент останется в базе."
        onConfirm={() => void confirmRemoveRepair()}
        onClose={() => setRemovingRepair(null)}
      />

      <BackupDialog open={backupOpen} onClose={() => setBackupOpen(false)} />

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

interface HeaderNavButtonProps {
  icon: ReactNode
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
}

/** Кнопка раздела в шапке. Открытый раздел подсвечен. */
function HeaderNavButton({ icon, label, active = false, disabled = false, onClick }: HeaderNavButtonProps) {
  return (
    <Button
      color="inherit"
      startIcon={icon}
      onClick={onClick}
      disabled={disabled}
      aria-current={active ? 'page' : undefined}
      sx={{
        flexShrink: 0,
        color: active ? 'text.primary' : 'text.secondary',
        ...(active && { bgcolor: 'action.selected', '&:hover': { bgcolor: 'action.selected' } })
      }}
    >
      {label}
    </Button>
  )
}

interface ScreenToolbarProps {
  /** Поле поиска клиента. */
  search: ReactNode
  /** Надпись на кнопке возврата к списку — она появляется, когда открыт клиент. */
  backLabel: string
  clientOpen: boolean
  onBack: () => void
  /** Действия раздела — справа. */
  children?: ReactNode
}

/** Верхняя строка раздела: поиск клиента, возврат к списку, когда открыт клиент, и действия раздела. */
function ScreenToolbar({ search, backLabel, clientOpen, onBack, children }: ScreenToolbarProps) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
      <Box sx={{ flexGrow: 1, minWidth: 0, display: 'flex' }}>{search}</Box>
      {clientOpen && (
        <Button variant="outlined" startIcon={<ArrowBackIcon />} onClick={onBack} sx={{ flexShrink: 0 }}>
          {backLabel}
        </Button>
      )}
      {children}
    </Stack>
  )
}

interface NotFoundAlertProps {
  phone: string
  /** Что сделать, чтобы клиент появился. */
  hint: string
  actionLabel?: string
  onAction?: () => void
}

/** Клиента с введённым номером ещё нет — подсказываем, как он появится. */
function NotFoundAlert({ phone, hint, actionLabel, onAction }: NotFoundAlertProps) {
  return (
    <Alert
      severity="info"
      variant="outlined"
      action={
        actionLabel && onAction ? (
          <Button color="inherit" size="small" onClick={onAction}>
            {actionLabel}
          </Button>
        ) : undefined
      }
    >
      Клиент с номером {formatPhone(phone)} ещё не сохранён. {hint}
    </Alert>
  )
}
