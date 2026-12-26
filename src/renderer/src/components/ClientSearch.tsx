import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Ref } from 'react'
import SearchIcon from '@mui/icons-material/Search'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import InputAdornment from '@mui/material/InputAdornment'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { formatPhone, plural } from '@shared/format'
import type { ClientSummary } from '@shared/types'
import { api } from '@renderer/lib/api'
import { useDebouncedValue } from '@renderer/lib/hooks'

export interface ClientSearchHandle {
  focus(): void
}

interface Props {
  ref?: Ref<ClientSearchHandle>
  /** Текст в поле. Состоянием владеет родитель — например, чтобы очистить поиск при возврате на главный экран. */
  query: string
  onQueryChange: (value: string) => void
  onSelect: (client: ClientSummary) => void
  /** Вызывается, когда нажали Enter с текстом, не выбрав вариант из списка. */
  onSubmit: (raw: string) => void
  /** Размер поля и предельная ширина: на экране заказов поле крупное. */
  size?: 'small' | 'medium'
  maxWidth?: number
}

const MIN_QUERY_LENGTH = 2

export function ClientSearch({ ref, query, onQueryChange, onSelect, onSubmit, size = 'small', maxWidth = 460 }: Props) {
  const [options, setOptions] = useState<ClientSummary[]>([])
  const [loading, setLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const debouncedQuery = useDebouncedValue(query, 200)

  useEffect(() => {
    const text = debouncedQuery.trim()
    if (text.length < MIN_QUERY_LENGTH) {
      setOptions([])
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    api
      .searchClients(text)
      .then((found) => {
        if (!cancelled) setOptions(found)
      })
      .catch(() => {
        if (!cancelled) setOptions([])
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [debouncedQuery])

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus()
  }))

  return (
    <Autocomplete<ClientSummary, false, false, true>
      freeSolo
      size={size}
      options={options}
      loading={loading}
      filterOptions={(x) => x}
      inputValue={query}
      onInputChange={(_event, value) => onQueryChange(value)}
      value={null}
      onChange={(_event, value) => {
        if (typeof value === 'string') onSubmit(value)
        else if (value) onSelect(value)
      }}
      getOptionLabel={(option) => (typeof option === 'string' ? option : formatPhone(option.phone))}
      isOptionEqualToValue={(option, value) => option.phone === (typeof value === 'string' ? value : value.phone)}
      noOptionsText={query.trim().length < MIN_QUERY_LENGTH ? 'Введите не меньше двух символов' : 'Клиенты не найдены'}
      renderOption={(props, option) => {
        const { key, ...rest } = props
        return (
          <li key={key} {...rest}>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {option.name || 'Без имени'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {formatPhone(option.phone)}
              </Typography>
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
              {option.orderCount} {plural(option.orderCount, ['заказ', 'заказа', 'заказов'])}
            </Typography>
          </li>
        )
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          inputRef={inputRef}
          size={size}
          placeholder="Поиск клиента: телефон или имя"
          slotProps={{
            ...params.slotProps,
            input: {
              ...params.slotProps.input,
              startAdornment: (
                <InputAdornment position="start">
                  {loading ? <CircularProgress size={16} /> : <SearchIcon fontSize="small" />}
                </InputAdornment>
              )
            }
          }}
          sx={{ bgcolor: 'background.paper', borderRadius: 1.25 }}
        />
      )}
      // Поле занимает всю ширину родителя, но не больше maxWidth.
      sx={{ width: '100%', maxWidth }}
    />
  )
}
