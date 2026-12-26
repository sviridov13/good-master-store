import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import InputAdornment from '@mui/material/InputAdornment'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import { isValidStockQuantity, normalizePartNumber, parseQuantity } from '@shared/format'
import type { Part } from '@shared/types'
import { api, errorMessage } from '@renderer/lib/api'

interface Props {
  /** Изменяемая запчасть; null — добавление новой. */
  part: Part | null
  /** Артикул, подставленный в форму добавления. */
  initialNumber: string
  onClose: () => void
  onSaved: (part: Part, created: boolean) => void
}

/** Форма запчасти на складе: артикул, название и количество. Enter отправляет форму. */
export function StockPartDialog({ part, initialNumber, onClose, onSaved }: Props) {
  const creating = part === null
  const [number, setNumber] = useState(part?.number ?? initialNumber)
  const [name, setName] = useState(part?.name ?? '')
  // Новую запчасть по умолчанию ставим на склад в одном экземпляре.
  const [quantity, setQuantity] = useState(String(part?.stockQuantity ?? 1))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (): Promise<void> => {
    const parsedQuantity = parseQuantity(quantity)
    const problem = !normalizePartNumber(number)
      ? 'Укажите артикул'
      : !name.trim()
        ? 'Укажите название запчасти'
        : null
    if (problem) {
      setError(problem)
      return
    }
    if (!isValidStockQuantity(parsedQuantity)) {
      setError('Количество — целое число от 1')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const saved = await api.saveStockPart({ number, name, stockQuantity: parsedQuantity }, part?.number)
      onSaved(saved, creating)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onClose={saving ? undefined : onClose}
      maxWidth="xs"
      fullWidth
      aria-labelledby="stock-part-dialog-title"
    >
      {/* Enter в любом поле отправляет форму. Штатная проверка required выключена: ошибка
          показывается внутри формы, как и в остальных диалогах приложения. */}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void handleSubmit()
        }}
      >
        <DialogTitle id="stock-part-dialog-title">
          {creating ? 'Запчасть на склад' : `Запчасть ${part.number}`}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label="Артикул"
              required
              autoFocus
              value={number}
              onChange={(event) => setNumber(event.target.value)}
              placeholder="Например, 26300-35505"
              slotProps={{ htmlInput: { spellCheck: false } }}
            />
            <TextField
              label="Название"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Тормозные колодки передние"
            />
            <TextField
              label="Количество"
              required
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              slotProps={{
                input: { endAdornment: <InputAdornment position="end">шт.</InputAdornment> },
                htmlInput: { inputMode: 'numeric', style: { textAlign: 'right' } }
              }}
              sx={{ width: 180 }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={saving} color="inherit">
            Отмена
          </Button>
          <Button type="submit" variant="contained" disabled={saving}>
            {saving ? 'Сохранение…' : 'Сохранить'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
