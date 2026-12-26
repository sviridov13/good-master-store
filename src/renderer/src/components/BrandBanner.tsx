import Box from '@mui/material/Box'
import { useTheme } from '@mui/material/styles'
import wordmark from '@renderer/assets/brand-wordmark.png'

/** Эмблема над карточками разделов: логотип «Хороший мастер» на прозрачном фоне. */
export function BrandBanner() {
  const theme = useTheme()

  return (
    <Box
      component="img"
      src={wordmark}
      alt="Хороший мастер — ремонт техники"
      draggable={false}
      sx={{
        display: 'block',
        // Стек Material UI обнуляет отступы прямых потомков, поэтому в нём центрирует align-self,
        // а автоотступы работают в обычном блочном родителе.
        mx: 'auto',
        alignSelf: 'center',
        width: '100%',
        maxWidth: 600,
        // На низком окне эмблема меньше — иначе карточки разделов не помещаются на первый экран.
        '@media (max-height: 720px)': { maxWidth: 440 },
        // Чёрный логотип не виден на тёмном фоне — обращаем в белый.
        filter: theme.palette.mode === 'dark' ? 'invert(1)' : undefined
      }}
    />
  )
}
