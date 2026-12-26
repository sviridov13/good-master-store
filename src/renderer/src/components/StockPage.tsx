import { useCallback, useEffect, useState } from 'react'
import AddIcon from '@mui/icons-material/Add'
import DeleteIcon from '@mui/icons-material/Delete'
import EditIcon from '@mui/icons-material/Edit'
import InventoryIcon from '@mui/icons-material/Inventory2'
import SearchIcon from '@mui/icons-material/Search'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableContainer from '@mui/material/TableContainer'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { normalizePartNumber, plural } from '@shared/format'
import type { Part } from '@shared/types'
import { api, errorMessage } from '@renderer/lib/api'
import { MONO_FONT_FAMILY } from '@renderer/theme'
import { ConfirmDialog } from './ConfirmDialog'
import { QuantityCell } from './QuantityCell'
import { StockPartDialog } from './StockPartDialog'

interface EditorRequest {
  /** Изменяемая запчасть; null — добавление новой. */
  part: Part | null
  /** Артикул, подставленный в форму добавления. */
  number: string
}

interface Props {
  onNotify: (severity: 'success' | 'error', text: string) => void
}

const COLSPAN = 4

/** Раздел «Склад»: запчасти в наличии — артикул, название и количество. */
export function StockPage({ onNotify }: Props) {
  // null, пока список не загрузился, — чтобы не мигнуло «на складе пусто».
  const [parts, setParts] = useState<Part[] | null>(null)
  const [filter, setFilter] = useState('')
  const [editor, setEditor] = useState<EditorRequest | null>(null)
  const [removing, setRemoving] = useState<Part | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const load = useCallback(async (): Promise<void> => {
    try {
      setParts(await api.listStock())
      setLoadError(null)
    } catch (err) {
      setParts([])
      setLoadError(errorMessage(err))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const needle = normalizePartNumber(filter)
  const visible = (parts ?? []).filter(
    (part) => !needle || part.number.includes(needle) || part.name.toLowerCase().includes(needle.toLowerCase())
  )
  const count = parts?.length ?? 0
  const total = parts?.reduce((sum, part) => sum + part.stockQuantity, 0) ?? 0

  const openEditor = (part: Part | null, number = ''): void => setEditor({ part, number })

  const handleSaved = async (saved: Part, created: boolean): Promise<void> => {
    setEditor(null)
    await load()
    onNotify(
      'success',
      created
        ? `Артикул ${saved.number} добавлен на склад — ${saved.stockQuantity} шт.`
        : `Запчасть ${saved.number} обновлена — ${saved.stockQuantity} шт.`
    )
  }

  // Правка количества прямо в строке: список обновляется на месте, без перезагрузки.
  const changeQuantity = async (part: Part, quantity: number): Promise<void> => {
    try {
      const updated = await api.setStockQuantity(part.number, quantity)
      setParts((list) => (list ? list.map((item) => (item.number === updated.number ? updated : item)) : list))
      onNotify('success', `${part.number}: на складе ${quantity} шт.`)
    } catch (err) {
      onNotify('error', errorMessage(err))
    }
  }

  const confirmRemove = async (): Promise<void> => {
    if (!removing) return
    const number = removing.number
    setRemoving(null)
    try {
      await api.removeStockPart(number)
      await load()
      onNotify('success', `Артикул ${number} убран со склада`)
    } catch (err) {
      onNotify('error', errorMessage(err))
    }
  }

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, overflow: 'hidden' }}>
      <Box sx={{ px: 2.5, py: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1.5 }}>
          {/* flexBasis вместо одного minWidth: иначе блок занимает ширину текста и уводит поиск на новую строку. */}
          <Box sx={{ flexGrow: 1, flexBasis: { xs: '100%', md: 260 }, minWidth: 0 }}>
            <Typography variant="h6">Запчасти в наличии</Typography>
            <Typography variant="body2" color="text.secondary">
              {count > 0
                ? `${count} ${plural(count, ['позиция', 'позиции', 'позиций'])} · всего ${total} шт. · они первыми показываются в подсказках при добавлении заказа.`
                : 'Склад пуст. Добавьте запчасти, которые есть в наличии, — они первыми появятся в подсказках при добавлении заказа.'}
            </Typography>
          </Box>
          <TextField
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Поиск: артикул или название"
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" />
                  </InputAdornment>
                )
              }
            }}
            sx={{ width: { xs: '100%', sm: 300 } }}
          />
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => openEditor(null)} sx={{ flexShrink: 0 }}>
            Добавить запчасть
          </Button>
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

      {parts === null ? (
        <Stack sx={{ alignItems: 'center', py: 8 }}>
          <CircularProgress size={26} />
        </Stack>
      ) : (
        <TableContainer>
          <Table size="small" sx={{ minWidth: 680 }} aria-label="Запчасти на складе">
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: '28%' }}>Артикул</TableCell>
                <TableCell>Название</TableCell>
                <TableCell align="right" sx={{ width: 120 }}>
                  Количество
                </TableCell>
                <TableCell align="right">Действия</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {visible.length === 0 && (
                <TableRow>
                  <TableCell colSpan={COLSPAN}>
                    <Stack spacing={1.5} sx={{ alignItems: 'center', py: 7, textAlign: 'center' }}>
                      <InventoryIcon sx={{ fontSize: 44 }} color="disabled" />
                      <Typography variant="subtitle1">
                        {needle ? 'Ничего не найдено' : 'На складе пока нет запчастей'}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 440 }}>
                        {needle
                          ? `По запросу «${filter.trim()}» запчастей на складе нет.`
                          : 'Добавьте запчасти, которые есть в наличии, — они первыми появятся в подсказках при добавлении заказа.'}
                      </Typography>
                      <Button
                        variant={needle ? 'outlined' : 'contained'}
                        startIcon={<AddIcon />}
                        onClick={() => openEditor(null, needle ? filter.trim() : '')}
                        sx={{ mt: 1 }}
                      >
                        Добавить запчасть
                      </Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              )}
              {visible.map((part) => (
                <TableRow key={part.number} hover>
                  <TableCell sx={{ fontFamily: MONO_FONT_FAMILY, whiteSpace: 'nowrap' }}>{part.number}</TableCell>
                  <TableCell>{part.name}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <QuantityCell
                      part={part}
                      onCommit={changeQuantity}
                      onInvalid={(text) => onNotify('error', text)}
                    />
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Tooltip title="Изменить">
                      <IconButton
                        size="small"
                        onClick={() => openEditor(part)}
                        aria-label={`Изменить запчасть ${part.number}`}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Убрать со склада">
                      <IconButton
                        size="small"
                        onClick={() => setRemoving(part)}
                        aria-label={`Убрать со склада ${part.number}`}
                        color="error"
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {editor && (
        <StockPartDialog
          part={editor.part}
          initialNumber={editor.number}
          onClose={() => setEditor(null)}
          onSaved={(saved, created) => void handleSaved(saved, created)}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        title={`Убрать со склада ${removing?.number}?`}
        text="Запчасть больше не будет показываться в подсказках при добавлении заказа. История заказов с ней останется."
        confirmLabel="Убрать со склада"
        onConfirm={() => void confirmRemove()}
        onClose={() => setRemoving(null)}
      />
    </Paper>
  )
}
