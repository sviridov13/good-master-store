import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import mark from '@renderer/assets/brand-mark.png'

/** Знак «Хороший мастер» (вилка в кольце) в шапке, слева от названия. В тёмной теме — белый. */
export function BrandMark() {
  const theme = useTheme()

  return (
    <Box
      component="img"
      src={mark}
      alt=""
      draggable={false}
      sx={{
        display: 'block',
        width: 32,
        height: 32,
        // Чёрный знак не виден на тёмном фоне — обращаем в белый.
        filter: theme.palette.mode === 'dark' ? 'invert(1)' : undefined
      }}
    />
  )
}
