import { useCallback, useEffect, useState } from 'react'
import SearchIcon from '@mui/icons-material/Search'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import InputAdornment from '@mui/material/InputAdornment'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { normalizePhone, plural } from '@shared/format'
import type { Repair, RepairSort } from '@shared/types'
import { api, errorMessage } from '@renderer/lib/api'
import { RecentRepairs } from './RecentRepairs'

type Mode = 'active' | 'all'

/** Активных показываем все (в пределах ограничения слоя данных), «все» — только последние. */
const LIMITS: Record<Mode, number> = { active: 200, all: 15 }

interface Props {
  /** Меняется, когда заявки могли измениться, — список перечитывается. */
  refreshKey: number
  onPick: (repair: Repair) => void
  /** Открывает окно печати заявки — по значку принтера в строке списка. */
  onPrint: (repair: Repair) => void
  onNewRepair: () => void
}

/** Список заявок на ремонт — рабочая очередь мастерской. По умолчанию только невыполненные, срочные сверху. */
export function RepairsBoard({ refreshKey, onPick, onPrint, onNewRepair }: Props) {
  const [mode, setMode] = useState<Mode>('active')
  const [sort, setSort] = useState<RepairSort>('urgency')
  // null, пока список не загрузился, — чтобы не мигнуло «заявок нет».
  const [rows, setRows] = useState<Repair[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  const active = mode === 'active'

  const load = useCallback(async (): Promise<void> => {
    try {
      setRows(await api.listRepairs(undefined, { activeOnly: active, sort, limit: LIMITS[mode] }))
      setLoadError(null)
    } catch (err) {
      setRows([])
      setLoadError(errorMessage(err))
    }
  }, [active, mode, sort])

  // Другой режим или обновление — сначала стираем прежний список, потом грузим новый.
  useEffect(() => {
    setRows(null)
    void load()
  }, [load, refreshKey])

  const needle = filter.trim().toLowerCase()
  const digits = normalizePhone(filter)
  const visible = (rows ?? []).filter(
    (row) =>
      !needle ||
      row.clientName.toLowerCase().includes(needle) ||
      row.deviceName.toLowerCase().includes(needle) ||
      row.description.toLowerCase().includes(needle) ||
      row.workDone.toLowerCase().includes(needle) ||
      (digits !== '' && row.clientPhone.includes(digits))
  )
  const count = rows?.length ?? 0
  const sortNote = sort === 'urgency' ? 'срочные сверху' : 'новые сверху'

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
      <Box sx={{ px: 2.5, py: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1.5 }}>
          {/* flexBasis вместо одного minWidth: иначе блок занимает ширину текста и уводит переключатели на новую строку. */}
          <Box sx={{ flexGrow: 1, flexBasis: { xs: '100%', md: 240 }, minWidth: 0 }}>
            <Typography variant="h6">{active ? 'Активные заявки' : 'Последние заявки'}</Typography>
            <Typography variant="body2" color="text.secondary">
              {active
                ? count > 0
                  ? `${count} ${plural(count, ['заявка', 'заявки', 'заявок'])} в работе — ещё не выполненные · ${sortNote}`
                  : 'Заявки в работе появятся здесь — как только вы примете технику в ремонт.'
                : `Последние ${LIMITS.all} заявок — щёлкните по заявке, чтобы открыть её.`}
            </Typography>
          </Box>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={mode}
            onChange={(_event, value: Mode | null) => {
              if (value) setMode(value)
            }}
            aria-label="Какие заявки показывать"
          >
            <ToggleButton value="active">Активные</ToggleButton>
            <ToggleButton value="all">Все</ToggleButton>
          </ToggleButtonGroup>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={sort}
            onChange={(_event, value: RepairSort | null) => {
              if (value) setSort(value)
            }}
            aria-label="Сортировка заявок"
          >
            <ToggleButton value="urgency">По срочности</ToggleButton>
            <ToggleButton value="date">По дате</ToggleButton>
          </ToggleButtonGroup>
          <TextField
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Техника, неисправность"
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                )
              }
            }}
            sx={{ width: { xs: '100%', md: 250 } }}
          />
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
        <RecentRepairs
          rows={visible}
          onPick={onPick}
          onPrint={onPrint}
          onNewRepair={onNewRepair}
          emptyTitle={needle ? 'Ничего не найдено' : active ? 'Активных заявок нет' : 'Заявок пока нет'}
          emptyText={
            needle
              ? `По запросу «${filter.trim()}» заявок нет.`
              : active
                ? 'Все заявки выполнены. Новая появится здесь, как только вы примете технику в ремонт.'
                : 'Нажмите «Новая заявка», чтобы принять технику в ремонт.'
          }
        />
      )}
    </Paper>
  )
}
