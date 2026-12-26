import { useRef, useState } from 'react'
import ButtonBase from '@mui/material/ButtonBase'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import { isValidStockQuantity, parseQuantity } from '@shared/format'
import type { Part } from '@shared/types'

interface Props {
  part: Part
  /** Сохраняет новое количество. Ошибку показывает родитель, поле после этого закрывается. */
  onCommit: (part: Part, quantity: number) => Promise<void>
  onInvalid: (message: string) => void
}

/**
 * Количество в строке склада. Нажмите на число, чтобы поправить:
 * Enter или уход из поля сохраняют, Escape отменяет.
 */
export function QuantityCell({ part, onCommit, onInvalid }: Props) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  // Enter убирает поле, и браузер может прислать blur уже убранного поля — от двойного сохранения.
  const settled = useRef(false)

  const startEditing = (): void => {
    settled.current = false
    setValue(String(part.stockQuantity))
    setEditing(true)
  }

  const finish = async (save: boolean): Promise<void> => {
    if (settled.current) return
    settled.current = true
    setEditing(false)
    if (!save) return

    const quantity = parseQuantity(value)
    if (!isValidStockQuantity(quantity)) {
      onInvalid('Количество — целое число от 1')
      return
    }
    if (quantity === part.stockQuantity) return

    setSaving(true)
    try {
      await onCommit(part, quantity)
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <TextField
        size="small"
        autoFocus
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={() => {
          // Переключение на другое окно тоже даёт blur — правку при этом не закрываем.
          if (document.hasFocus()) void finish(true)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void finish(true)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            void finish(false)
          }
        }}
        aria-label={`Количество: ${part.number}`}
        slotProps={{
          htmlInput: {
            inputMode: 'numeric',
            'aria-label': `Количество: ${part.number}`,
            style: { textAlign: 'right' }
          }
        }}
        sx={{ width: 96 }}
      />
    )
  }

  return (
    <Tooltip title="Нажмите, чтобы изменить">
      <ButtonBase
        onClick={startEditing}
        disabled={saving}
        aria-label={`Изменить количество: ${part.number}`}
        // Отрицательный отступ справа прижимает число к краю ячейки, хотя у кнопки есть поля.
        sx={{ borderRadius: 1, px: 1, py: 0.25, mr: -1, '&:hover': { bgcolor: 'action.hover' } }}
      >
        <Typography component="span" variant="body2" sx={{ fontWeight: 600 }}>
          {part.stockQuantity}
        </Typography>
        <Typography component="span" variant="caption" color="text.secondary">
          {' шт.'}
        </Typography>
      </ButtonBase>
    </Tooltip>
  )
}
