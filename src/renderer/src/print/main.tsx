import React from 'react'
import ReactDOM from 'react-dom/client'
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import { buildTheme } from '@renderer/theme'
import { PrintApp } from './PrintApp'
import './print.css'

// Документ всегда рисуем на «белой бумаге» — независимо от тёмной темы системы.
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider theme={buildTheme('light')}>
      <CssBaseline />
      <PrintApp />
    </ThemeProvider>
  </React.StrictMode>
)
