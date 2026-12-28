import { useEffect, useRef, useState } from 'react'
import CloudUploadOutlined from '@mui/icons-material/CloudUploadOutlined'
import OpenInNew from '@mui/icons-material/OpenInNew'
import Visibility from '@mui/icons-material/Visibility'
import VisibilityOff from '@mui/icons-material/VisibilityOff'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import InputAdornment from '@mui/material/InputAdornment'
import LinearProgress from '@mui/material/LinearProgress'
import Link from '@mui/material/Link'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { CLIENT_ID_PATTERN, YANDEX_OAUTH_NEW_APP_URL, yandexTokenPage } from '@shared/backup'
import { formatBytes, formatDateTime } from '@shared/format'
import type { BackupInfo, BackupSettingsInput, YandexDiskInfo } from '@shared/types'
import { api, errorMessage } from '@renderer/lib/api'

interface Props {
  open: boolean
  onClose: () => void
}

type Busy = 'load' | 'save' | 'check' | 'connect' | 'run' | null

/** Отклик на действие — показывается в самом окне. */
interface Note {
  severity: 'success' | 'error' | 'info'
  text: string
}

/** Что происходит в окне: создание копии занимает несколько секунд, вход в Яндекс — сколько нужно пользователю. */
const BUSY_LABEL: Record<Exclude<Busy, null>, string> = {
  load: 'Читаем настройки…',
  save: 'Сохраняем…',
  check: 'Проверяем токен…',
  connect: 'Откройте окно Яндекса: войдите под своим аккаунтом и разрешите доступ',
  run: 'Создаём копию: снимок базы, архив, загрузка на Диск…'
}

function statusOf(info: BackupInfo): { severity: 'success' | 'error' | 'info'; text: string } {
  const { state } = info
  // Ошибка показывается, только если она случилась позже последней удачной копии.
  const failedLater = state.lastError !== null && (state.lastBackupAt === null || (state.lastErrorAt ?? '') > state.lastBackupAt)
  if (failedLater) {
    const when = state.lastErrorAt ? ` (${formatDateTime(state.lastErrorAt)})` : ''
    return { severity: 'error', text: `Последняя попытка не удалась${when}: ${state.lastError}` }
  }
  if (state.lastBackupAt !== null && state.lastBackupName !== null) {
    return {
      severity: 'success',
      text: `Последняя копия: ${formatDateTime(state.lastBackupAt)} · ${state.lastBackupName} · ${formatBytes(state.lastBackupSize ?? 0)}`
    }
  }
  return {
    severity: 'info',
    text: `Копий ещё не было. Копия — архив с базой целиком, он загружается в папку ${info.folder} на вашем Диске.`
  }
}

const diskTitle = (disk: YandexDiskInfo): string => `Яндекс Диск подключён${disk.login ? ` (${disk.login})` : ''}`
const freeSpace = (disk: YandexDiskInfo): string =>
  `Свободно ${formatBytes(Math.max(0, disk.totalBytes - disk.usedBytes))} из ${formatBytes(disk.totalBytes)}`

/**
 * Окно резервного копирования: подключение Яндекс Диска, копия сейчас и расписание.
 * Диск подключают в окне Яндекса — токен приложение забирает само; вставить токен вручную
 * можно как запасной способ. Отклик на каждое действие показывается здесь же — всплывающее
 * уведомление ложилось бы на кнопки окна, которое после действия остаётся открытым.
 */
export function BackupDialog({ open, onClose }: Props) {
  const [info, setInfo] = useState<BackupInfo | null>(null)
  const [clientId, setClientId] = useState('')
  const [token, setToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [manual, setManual] = useState(false)
  const [keepCount, setKeepCount] = useState('14')
  const [autoDaily, setAutoDaily] = useState(true)
  const [busy, setBusy] = useState<Busy>(null)
  const [error, setError] = useState<string | null>(null)
  const [action, setAction] = useState<Note | null>(null)
  const [disk, setDisk] = useState<YandexDiskInfo | null>(null)
  const [diskProblem, setDiskProblem] = useState<string | null>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const paperRef = useRef<HTMLDivElement>(null)

  /**
   * Возвращает фокус окну после действия. Нажатая кнопка на время работы блокируется
   * и теряет фокус — тогда Esc перестаёт закрывать окно, пока в него снова не щёлкнут.
   */
  const focusDialog = (): void => {
    paperRef.current?.focus({ preventScroll: true })
  }

  // При каждом открытии — свежие настройки и память о копиях из main-процесса.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setBusy('load')
    setError(null)
    setAction(null)
    setToken('')
    setShowToken(false)
    setManual(false)
    setDisk(null)
    setDiskProblem(null)
    api
      .getBackupInfo()
      .then((loaded) => {
        if (cancelled) return
        setInfo(loaded)
        setClientId(loaded.settings.yandexClientId)
        setKeepCount(String(loaded.settings.keepCount))
        setAutoDaily(loaded.settings.autoDaily)
        // Подключённый Диск проверяем сразу: токен, который перестал действовать, виден без действий пользователя.
        if (loaded.hasToken) {
          api
            .checkYandexDisk('')
            .then((checked) => {
              if (!cancelled) setDisk(checked)
            })
            .catch((err: unknown) => {
              if (!cancelled) setDiskProblem(errorMessage(err))
            })
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorMessage(err))
      })
      .finally(() => {
        if (!cancelled) setBusy(null)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const connected = info?.hasToken ?? false
  const keep = Number(keepCount)
  const keepValid = Number.isInteger(keep) && keep >= 1 && keep <= 200
  const clientIdValid = CLIENT_ID_PATTERN.test(clientId.trim())
  const dirty =
    info !== null &&
    (clientId.trim() !== info.settings.yandexClientId ||
      (keepValid && keep !== info.settings.keepCount) ||
      autoDaily !== info.settings.autoDaily ||
      token.trim() !== '')

  const collect = (extra: Partial<BackupSettingsInput> = {}): BackupSettingsInput => ({
    yandexClientId: clientId.trim(),
    keepCount: keep,
    autoDaily,
    ...(token.trim() ? { token: token.trim() } : {}),
    ...extra
  })

  /** Подставляет в поля то, что main-процесс вернул после сохранения. */
  const apply = (loaded: BackupInfo): void => {
    setInfo(loaded)
    setClientId(loaded.settings.yandexClientId)
    setKeepCount(String(loaded.settings.keepCount))
    setAutoDaily(loaded.settings.autoDaily)
    setToken('')
  }

  const handleSave = async (): Promise<void> => {
    setBusy('save')
    setError(null)
    setAction(null)
    try {
      apply(await api.saveBackupSettings(collect()))
      setAction({ severity: 'success', text: 'Настройки сохранены' })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
      focusDialog()
    }
  }

  const handleForget = async (): Promise<void> => {
    setBusy('save')
    setError(null)
    setAction(null)
    try {
      apply(await api.saveBackupSettings(collect({ token: undefined, clearToken: true })))
      setDisk(null)
      setDiskProblem(null)
      setAction({ severity: 'info', text: 'Сохранённый токен убран' })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
      focusDialog()
    }
  }

  /** Окно Яндекса: приложение забирает токен само; поля не перезаполняем, чтобы правки не пропали. */
  const handleConnect = async (): Promise<void> => {
    setBusy('connect')
    setError(null)
    setAction(null)
    setDiskProblem(null)
    try {
      const connectedDisk = await api.connectYandexDisk(clientId.trim())
      if (connectedDisk === null) {
        setAction({ severity: 'info', text: 'Подключение не завершено' })
      } else {
        // Успех показывает строка подключения выше — вторая с тем же текстом не нужна.
        setDisk(connectedDisk)
        api
          .getBackupInfo()
          .then((loaded) => {
            setInfo(loaded)
            setToken('')
          })
          .catch(() => undefined)
      }
    } catch (err) {
      setAction({ severity: 'error', text: errorMessage(err) })
    } finally {
      setBusy(null)
      focusDialog()
    }
  }

  const handleCheck = async (): Promise<void> => {
    setBusy('check')
    setError(null)
    setAction(null)
    try {
      const checked = await api.checkYandexDisk(token.trim())
      setDisk(checked)
      setDiskProblem(null)
      setAction({ severity: 'success', text: `${diskTitle(checked)}. ${freeSpace(checked)}` })
    } catch (err) {
      setAction({ severity: 'error', text: errorMessage(err) })
    } finally {
      setBusy(null)
      focusDialog()
    }
  }

  const handleRun = async (): Promise<void> => {
    setBusy('run')
    setError(null)
    setAction(null)
    // Ход копии и её итог — в начале содержимого окна; показываем их, даже если его прокрутили.
    contentRef.current?.scrollTo({ top: 0 })
    let saving = true
    try {
      // Несохранённые настройки применяем сразу — иначе копия ушла бы со старым числом хранимых копий.
      if (dirty) apply(await api.saveBackupSettings(collect()))
      saving = false
      await api.runBackup()
    } catch (err) {
      // Неудача самой копии уже записана в состояние и появится в строке статуса сверху.
      if (saving) setError(errorMessage(err))
    } finally {
      // Итог — в строке статуса. Поля не перезаполняем: правки, сделанные пока шла копия, не должны пропасть.
      api.getBackupInfo().then(setInfo).catch(() => undefined)
      setBusy(null)
      focusDialog()
    }
  }

  const openTokenPage = (): void => {
    window.open(yandexTokenPage(clientId.trim()), '_blank', 'noopener')
  }

  return (
    <Dialog
      open={open}
      onClose={busy === null ? onClose : undefined}
      maxWidth="sm"
      fullWidth
      scroll="paper"
      aria-labelledby="backup-dialog-title"
      slotProps={{ paper: { ref: paperRef } }}
    >
      <DialogTitle id="backup-dialog-title">Резервное копирование базы на Яндекс Диск</DialogTitle>
      <DialogContent ref={contentRef} dividers>
        <Stack spacing={2.5} sx={{ pt: 1.5 }}>
          {busy !== null && (
            <Stack spacing={0.5}>
              <LinearProgress aria-label={BUSY_LABEL[busy]} />
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                <Typography variant="caption" color="text.secondary" role="status">
                  {BUSY_LABEL[busy]}
                </Typography>
                {busy === 'connect' && (
                  <Button size="small" color="inherit" onClick={() => void api.cancelYandexConnect().catch(() => undefined)}>
                    Отмена
                  </Button>
                )}
              </Stack>
            </Stack>
          )}

          {info === null ? (
            !busy && <Alert severity="error">Не удалось прочитать настройки резервного копирования.</Alert>
          ) : (
            <Alert severity={statusOf(info).severity}>{statusOf(info).text}</Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}

          <Box>
            <Typography variant="subtitle2" component="h3">
              Яндекс Диск
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Нажмите «Подключить Яндекс Диск»: откроется окно Яндекса. Войдите под своим аккаунтом и разрешите
              доступ — токен приложение сохранит само. Копии уходят на Диск того аккаунта, под которым вы вошли.
            </Typography>

            <Stack spacing={1.5} sx={{ mt: 2 }}>
              <TextField
                label="ID приложения (ClientID)"
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
                error={!clientIdValid}
                helperText={
                  clientIdValid ? (
                    <>
                      Заполнен заранее. Можно указать ClientID{' '}
                      <Link href={YANDEX_OAUTH_NEW_APP_URL} target="_blank" rel="noopener">своего приложения</Link>{' '}
                      в Яндекс OAuth — тогда копии идут только на ваш Диск.
                    </>
                  ) : (
                    'ClientID — 32 латинские буквы и цифры'
                  )
                }
                slotProps={{ htmlInput: { autoComplete: 'off', spellCheck: false } }}
              />

              {connected && (
                <Alert severity={diskProblem ? 'warning' : 'success'}>
                  {diskProblem ? `Не удалось проверить подключение: ${diskProblem}` : disk ? `${diskTitle(disk)}. ${freeSpace(disk)}` : 'Яндекс Диск подключён'}
                </Alert>
              )}

              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1, alignItems: 'center' }}>
                <Button
                  variant={connected ? 'outlined' : 'contained'}
                  startIcon={<CloudUploadOutlined />}
                  onClick={() => void handleConnect()}
                  disabled={busy !== null || !clientIdValid}
                >
                  {connected ? 'Подключить заново' : 'Подключить Яндекс Диск'}
                </Button>
                {connected && (
                  <Button color="inherit" onClick={() => void handleForget()} disabled={busy !== null}>
                    Убрать сохранённый токен
                  </Button>
                )}
                <Button color="inherit" onClick={() => setManual((value) => !value)} disabled={busy !== null} aria-expanded={manual}>
                  {manual ? 'Скрыть поле токена' : 'Вставить токен вручную'}
                </Button>
              </Stack>

              {manual && (
                <Stack spacing={1.5}>
                  <TextField
                    label="OAuth-токен"
                    type={showToken ? 'text' : 'password'}
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    placeholder={connected && token === '' ? 'Сохранён — введите новый, чтобы заменить' : 'Вставьте токен со страницы Яндекса'}
                    helperText={info !== null && !info.tokenEncrypted && connected ? 'Токен хранится в папке данных без шифрования: система не предлагает его шифровать.' : undefined}
                    slotProps={{
                      htmlInput: { autoComplete: 'off', spellCheck: false },
                      input: {
                        endAdornment: (
                          <InputAdornment position="end">
                            <IconButton onClick={() => setShowToken((value) => !value)} edge="end" aria-label={showToken ? 'Скрыть токен' : 'Показать токен'}>
                              {showToken ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                            </IconButton>
                          </InputAdornment>
                        )
                      }
                    }}
                  />
                  <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
                    <Button
                      variant="outlined"
                      startIcon={<OpenInNew />}
                      onClick={openTokenPage}
                      disabled={busy !== null || !clientIdValid}
                    >
                      Открыть страницу токена
                    </Button>
                    <Button variant="outlined" onClick={() => void handleCheck()} disabled={busy !== null || token.trim() === ''}>
                      Проверить
                    </Button>
                  </Stack>
                </Stack>
              )}

              {action && <Alert severity={action.severity}>{action.text}</Alert>}
            </Stack>
          </Box>

          <Box>
            <Typography variant="subtitle2" component="h3">
              Расписание
            </Typography>
            <Stack spacing={1.5} sx={{ mt: 1.5 }}>
              <FormControlLabel
                control={<Checkbox checked={autoDaily} onChange={(event) => setAutoDaily(event.target.checked)} />}
                label="Копировать при запуске, если последняя копия старше суток"
              />
              <TextField
                label="Хранить копий на Диске"
                value={keepCount}
                onChange={(event) => setKeepCount(event.target.value)}
                error={!keepValid}
                helperText={keepValid ? 'Более старые уходят в корзину Диска' : 'От 1 до 200'}
                sx={{ width: 240 }}
                slotProps={{ htmlInput: { inputMode: 'numeric' } }}
              />
            </Stack>
          </Box>

          <Typography variant="body2" color="text.secondary">
            Чтобы восстановить базу из копии, закройте приложение, распакуйте архив и замените файл good-store-master.db
            в папке данных. Где папка и как вернуть копию — в README.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit" disabled={busy !== null}>
          Закрыть
        </Button>
        <Button variant="outlined" onClick={() => void handleSave()} disabled={busy !== null || !dirty || !clientIdValid || !keepValid}>
          Сохранить
        </Button>
        <Button
          variant="contained"
          startIcon={<CloudUploadOutlined />}
          onClick={() => void handleRun()}
          disabled={busy !== null || (!connected && token.trim() === '') || !clientIdValid || !keepValid}
        >
          Создать копию
        </Button>
      </DialogActions>
    </Dialog>
  )
}
