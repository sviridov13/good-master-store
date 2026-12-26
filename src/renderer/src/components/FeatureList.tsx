import CheckCircleOutlined from '@mui/icons-material/CheckCircleOutlined'
import Box from '@mui/material/Box'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import type { ReactNode } from 'react'
import readme from '../../../../README.md?raw'
import { MONO_FONT_FAMILY } from '@renderer/theme'

/** Встречающаяся в тексте раздела разметка: `код`, **жирный**, [текст](адрес). */
const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/

/** Пункты раздела «Возможности» из README — тот же текст, что в документации. */
function readFeatures(markdown: string): string[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const start = lines.findIndex((line) => line.trim() === '## Возможности')
  if (start === -1) return []

  const items: string[] = []
  for (const line of lines.slice(start + 1)) {
    // Раздел заканчивается на следующем заголовке любого уровня.
    if (/^#{1,6}\s/.test(line)) break
    const bullet = /^-\s+(.*)$/.exec(line)
    if (bullet) items.push(bullet[1])
    // Продолжение пункта на следующей строке — с отступом.
    else if (line.startsWith('  ') && items.length > 0) items[items.length - 1] += ` ${line.trim()}`
  }
  return items
}

const FEATURES = readFeatures(readme)

/** Текст пункта с разметкой README. Адрес ссылок не показывается — в приложении их открывать неоткуда. */
function renderInline(text: string): ReactNode[] {
  return text
    .split(INLINE)
    .filter((part) => part !== '')
    .map((part, index) => {
      if (part.startsWith('`')) {
        return (
          <Box
            key={index}
            component="code"
            sx={{
              fontFamily: MONO_FONT_FAMILY,
              fontSize: '0.9em',
              whiteSpace: 'nowrap',
              px: 0.5,
              borderRadius: 1,
              bgcolor: 'action.hover'
            }}
          >
            {part.slice(1, -1)}
          </Box>
        )
      }
      if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
      if (part.startsWith('[')) return part.replace(/^\[([^\]]+)\]\([^)]+\)$/, '$1')
      return part
    })
}

/** Перечень возможностей приложения под карточками разделов — раздел «Возможности» из README. */
export function FeatureList() {
  if (FEATURES.length === 0) return null

  return (
    <Paper variant="outlined" sx={{ borderRadius: 3, px: { xs: 2.5, md: 4.5 }, py: { xs: 2.5, md: 3.5 } }}>
      <Typography variant="h6" component="h2">
        Возможности
      </Typography>
      <Box
        component="ul"
        sx={{ m: 0, p: 0, mt: 2.5, listStyle: 'none', columnCount: { md: 2 }, columnGap: 7 }}
      >
        {FEATURES.map((item, index) => (
          <Box
            key={index}
            component="li"
            sx={{ display: 'flex', gap: 1.25, pb: 2.25, breakInside: 'avoid', '&:last-child': { pb: 0 } }}
          >
            <CheckCircleOutlined sx={{ flexShrink: 0, mt: 0.25, fontSize: 20, color: 'primary.main' }} />
            <Typography>{renderInline(item)}</Typography>
          </Box>
        ))}
      </Box>
    </Paper>
  )
}
