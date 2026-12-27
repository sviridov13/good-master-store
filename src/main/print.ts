import { app, BrowserWindow, dialog, ipcMain, screen } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { printableTitle } from '@shared/format'
import { IPC } from '@shared/ipc'
import type { IpcResult } from '@shared/ipc'
import type { PrintableKind, PrintOutcome, SavePdfOutcome } from '@shared/types'
import { readId } from './ipc'
import { restrictNavigation } from './navigation'
import { ValidationError, type StoreRepository } from './repository'

const PRINT_PRELOAD = path.join(__dirname, '../preload/print.js')
const PRINT_PAGE = path.join(__dirname, '../renderer/print.html')

// Размер листа и поля заданы в самом документе (правило @page), поэтому на принтер и в PDF
// уходит одно и то же.
const PRINT_OPTIONS = { silent: false, printBackground: true, color: true, pageSize: 'A4' as const }
const PDF_OPTIONS = { printBackground: true, preferCSSPageSize: true }

let printWindow: BrowserWindow | null = null
/** Какой документ сейчас открыт в окне печати — по нему называется файл при сохранении в PDF. */
let current: { kind: PrintableKind; id: number } | null = null

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err))

/**
 * Открывает окно печати с документом — заказом или заявкой на ремонт. Какой именно — страница узнаёт
 * из адреса. Если окно уже открыто — переводит на этот документ.
 */
export async function printDocument(kind: PrintableKind, id: number, parent: BrowserWindow | null): Promise<void> {
  if (!printWindow || printWindow.isDestroyed()) {
    // Лист A4 выше большинства экранов: окно не выше рабочего стола, лист прокручивается.
    const { height: screenHeight } = screen.getPrimaryDisplay().workAreaSize
    const win = new BrowserWindow({
      width: 920,
      height: Math.min(1040, screenHeight - 40),
      minWidth: 600,
      minHeight: 440,
      show: false,
      autoHideMenuBar: true,
      parent: parent ?? undefined,
      // Фон окна закрашивает весь лист при печати, включая поля, — поэтому только белый.
      // Серую подложку под лист задаёт сама страница.
      backgroundColor: '#ffffff',
      webPreferences: { preload: PRINT_PRELOAD }
    })
    if (process.platform !== 'darwin') win.setMenu(null)
    restrictNavigation(win)
    win.on('closed', () => {
      printWindow = null
      current = null
    })
    printWindow = win
  }

  current = { kind, id }
  const win = printWindow
  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  const query = `kind=${kind}&id=${id}`
  if (rendererUrl) await win.loadURL(`${rendererUrl}/print.html?${query}`)
  else await win.loadFile(PRINT_PAGE, { query: { kind, id: String(id) } })
  // Заголовок окну задаёт сама страница — по названию документа; он же уходит в колонтитул при печати.
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/** Вызов пришёл именно из этого окна — и оно живо. */
function isSender(event: IpcMainInvokeEvent, win: BrowserWindow | null): win is BrowserWindow {
  return win !== null && !win.isDestroyed() && event.sender === win.webContents
}

/** Ошибка внутри обработчика уходит обратно текстом, а не роняет main-процесс. */
async function guarded(run: () => Promise<IpcResult<unknown>>): Promise<IpcResult<unknown>> {
  try {
    return await run()
  } catch (err) {
    console.error('[print]', err)
    return { ok: false, error: errorText(err) }
  }
}

/**
 * Обработчики печати. Каждому окну доступно только своё: главное окно может открыть печать
 * заказа, окно печати — получить свой документ, напечатать его и закрыться.
 */
export function registerPrintIpc(repo: StoreRepository, getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC.printOrder, (event: IpcMainInvokeEvent, id: unknown) =>
    guarded(async () => {
      if (!isSender(event, getMainWindow())) throw new Error('Печать недоступна из этого окна')
      await printDocument('order', readId(id), getMainWindow())
      return { ok: true, data: undefined }
    })
  )

  ipcMain.handle(IPC.printRepair, (event: IpcMainInvokeEvent, id: unknown) =>
    guarded(async () => {
      if (!isSender(event, getMainWindow())) throw new Error('Печать недоступна из этого окна')
      await printDocument('repair', readId(id, 'заявки'), getMainWindow())
      return { ok: true, data: undefined }
    })
  )

  ipcMain.handle(IPC.printGetOrder, (event: IpcMainInvokeEvent, id: unknown) =>
    guarded(async () => {
      if (!isSender(event, printWindow)) throw new Error('Заказ доступен только в окне печати')
      const order = await repo.getOrder(readId(id))
      if (!order) throw new ValidationError('Заказ не найден — возможно, он уже удалён')
      return { ok: true, data: order }
    })
  )

  ipcMain.handle(IPC.printGetRepair, (event: IpcMainInvokeEvent, id: unknown) =>
    guarded(async () => {
      if (!isSender(event, printWindow)) throw new Error('Заявка доступна только в окне печати')
      const repair = await repo.getRepair(readId(id, 'заявки'))
      if (!repair) throw new ValidationError('Заявка не найдена — возможно, она уже удалена')
      return { ok: true, data: repair }
    })
  )

  ipcMain.handle(IPC.printPrint, (event: IpcMainInvokeEvent) =>
    guarded(async () => {
      const win = printWindow
      if (!isSender(event, win)) throw new Error('Печать доступна только из окна печати')
      const data = await new Promise<PrintOutcome>((resolve) => {
        win.webContents.print({ ...PRINT_OPTIONS }, (success, failureReason) => {
          if (success) resolve({ status: 'printed' })
          else if (/cancel/i.test(failureReason)) resolve({ status: 'cancelled' })
          else resolve({ status: 'failed', error: failureReason || 'Принтер не принял задание' })
        })
      })
      return { ok: true, data }
    })
  )

  ipcMain.handle(IPC.printSavePdf, (event: IpcMainInvokeEvent) =>
    guarded(async () => {
      const win = printWindow
      if (!isSender(event, win)) throw new Error('Сохранение доступно только из окна печати')
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: 'Сохранить документ в PDF',
        defaultPath: path.join(
          app.getPath('downloads'),
          current === null ? 'Документ.pdf' : `${printableTitle(current.kind, current.id)}.pdf`
        ),
        filters: [{ name: 'PDF', extensions: ['pdf'] }]
      })
      if (canceled || !filePath) return { ok: true, data: { status: 'cancelled' } satisfies SavePdfOutcome }

      try {
        await fs.writeFile(filePath, await win.webContents.printToPDF({ ...PDF_OPTIONS }))
      } catch (err) {
        console.error('[print] savePdf:', err)
        return { ok: true, data: { status: 'failed', error: `Не удалось сохранить PDF: ${errorText(err)}` } }
      }
      return { ok: true, data: { status: 'saved', filePath } satisfies SavePdfOutcome }
    })
  )

  ipcMain.on(IPC.printClose, (event) => {
    if (isSender(event, printWindow)) printWindow?.close()
  })
}
