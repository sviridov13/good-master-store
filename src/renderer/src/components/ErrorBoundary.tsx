import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/** Не даёт ошибке в интерфейсе показать пустой экран: вместо этого — понятное сообщение. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Ошибка интерфейса:', error, info.componentStack)
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <Stack spacing={2} sx={{ p: 4, maxWidth: 640, mx: 'auto', mt: 8 }}>
        <Alert severity="error">{this.state.error.message || 'Неизвестная ошибка'}</Alert>
        <Typography variant="body2" color="text.secondary">
          Если ошибка повторяется, перезапустите приложение. Данные в базе не затрагиваются.
        </Typography>
        <Button variant="outlined" onClick={() => this.setState({ error: null })} sx={{ alignSelf: 'flex-start' }}>
          Попробовать снова
        </Button>
      </Stack>
    )
  }
}
