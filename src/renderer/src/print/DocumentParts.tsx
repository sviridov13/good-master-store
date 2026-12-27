import type { ReactNode } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

/** Цвета печатного документа: он всегда на «белой бумаге», независимо от темы приложения. */
export const DOCUMENT_TEXT = '#111827'
export const DOCUMENT_MUTED = '#4b5563'

/** Надпись-подзаголовок печатного документа и её значение. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box>
      <Typography
        component="div"
        sx={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 1.2, textTransform: 'uppercase', color: DOCUMENT_MUTED }}
      >
        {label}
      </Typography>
      {children}
    </Box>
  )
}
