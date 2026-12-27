import { useCallback, useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { plural } from '@shared/format'
import type { OrderSummary } from '@shared/types'
import { api, errorMessage } from '@renderer/lib/api'
import { RecentOrders } from './RecentOrders'

type Mode = 'active' | 'all'

/** Активных показываем все (в пределах ограничения слоя данных), «все» — только последние. */
const LIMITS: Record<Mode, number> = { active: 200, all: 15 }

interface Props {
  /** Меняется, когда заказы могли измениться, — список перечитывается. */
  refreshKey: number
  onPick: (row: OrderSummary) => void
  /** Открывает окно печати заказа — по значку принтера в строке списка. */
  onPrint: (row: OrderSummary) => void
  onNewOrder: () => void
}

/** Последние активные заказы — рабочая очередь магазина. По умолчанию только заказы в работе. */
export function OrdersBoard({ refreshKey, onPick, onPrint, onNewOrder }: Props) {
  const [mode, setMode] = useState<Mode>('active')
  // null, пока список не загрузился, — чтобы не мигнуло «заказов нет».
  const [rows, setRows] = useState<OrderSummary[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const active = mode === 'active'

  const load = useCallback(async (): Promise<void> => {
    try {
      setRows(await api.recentOrders(LIMITS[mode], active))
      setLoadError(null)
    } catch (err) {
      setRows([])
      setLoadError(errorMessage(err))
    }
  }, [active, mode])

  // Другой режим или обновление — сначала стираем прежний список, потом грузим новый.
  useEffect(() => {
    setRows(null)
    void load()
  }, [load, refreshKey])

  const count = rows?.length ?? 0

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
      <Box sx={{ px: 2.5, py: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1.5 }}>
          {/* flexBasis вместо одного minWidth: иначе блок занимает ширину текста и уводит переключатель на новую строку. */}
          <Box sx={{ flexGrow: 1, flexBasis: { xs: '100%', md: 380 }, minWidth: 0 }}>
            <Typography variant="h6">{active ? 'Активные заказы' : 'Последние заказы'}</Typography>
            <Typography variant="body2" color="text.secondary">
              {active
                ? count > 0
                  ? `${count} ${plural(count, ['заказ', 'заказа', 'заказов'])} в работе: новые, заказанные у поставщика и прибывшие`
                  : 'Заказы в работе появятся здесь — как только вы создадите заказ.'
                : `Последние ${LIMITS.all} заказов — щёлкните по заказу, чтобы открыть его.`}
            </Typography>
          </Box>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={mode}
            onChange={(_event, value: Mode | null) => {
              if (value) setMode(value)
            }}
            aria-label="Какие заказы показывать"
          >
            <ToggleButton value="active">Активные</ToggleButton>
            <ToggleButton value="all">Все</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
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
        <RecentOrders
          rows={rows}
          onPick={onPick}
          onPrint={onPrint}
          onNewOrder={onNewOrder}
          emptyTitle={active ? 'Активных заказов нет' : 'Заказов пока нет'}
          emptyText={
            active
              ? 'Все заказы выданы или отменены. Создайте новый — он появится здесь.'
              : 'Создайте первый заказ — клиент и его автомобиль сохранятся автоматически, а по номеру телефона потом можно будет открыть историю заказов.'
          }
        />
      )}
    </Paper>
  )
}
