import { createTheme } from '@mui/material/styles'
import type { Theme } from '@mui/material/styles'
import type { CSSProperties } from 'react'

export type ColorMode = 'light' | 'dark'

/** Для телефонов, VIN и артикулов — чтобы цифры не «плясали». */
export const MONO_FONT_FAMILY =
  '"SF Mono", "Cascadia Mono", Consolas, "Liberation Mono", Menlo, monospace'

/** Текст, невидимый на экране, но читаемый программами чтения с экрана, — для колонок без видимого заголовка. */
export const SCREEN_READER_ONLY_STYLE: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0
}

/** Тёмные тона поверхностей взяты из Material Design 3 (surface container). */
const surfaces = {
  light: { default: '#f4f6f9', paper: '#ffffff' },
  dark: { default: '#111418', paper: '#1b1f26' }
}

/**
 * Тема в духе Material Design 3, настроенная под десктоп:
 * системный шрифт с кириллицей, компактные поля ввода, кнопки без капса.
 */
export function buildTheme(mode: ColorMode): Theme {
  return createTheme({
    palette: {
      mode,
      primary: { main: mode === 'light' ? '#1b5fbf' : '#a8c7fa' },
      secondary: { main: mode === 'light' ? '#006a60' : '#80cbc4' },
      background: surfaces[mode],
      divider: mode === 'light' ? 'rgba(27, 38, 59, 0.14)' : 'rgba(232, 238, 248, 0.16)'
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily:
        '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif',
      fontSize: 14,
      h6: { fontWeight: 700 },
      subtitle1: { fontWeight: 600 },
      subtitle2: { fontWeight: 700 },
      button: { textTransform: 'none', fontWeight: 600 }
    },
    components: {
      MuiButton: { defaultProps: { disableElevation: true } },
      MuiTextField: { defaultProps: { size: 'small' } },
      MuiAutocomplete: { defaultProps: { size: 'small' } },
      MuiTooltip: { defaultProps: { arrow: true } },
      MuiChip: { styleOverrides: { root: { fontWeight: 500 } } },
      MuiCard: {
        defaultProps: { variant: 'outlined' },
        styleOverrides: { root: { borderRadius: 12 } }
      },
      MuiTableCell: { styleOverrides: { head: { fontWeight: 700, whiteSpace: 'nowrap' } } }
    }
  })
}
