// Генерирует иконки приложения из build/icon.svg:
//   build/icon.png — 512×512 (macOS, Linux)
//   build/icon.ico — 16…256 px (Windows); варианты 16…32 px снимаются с мелкого варианта исходника
//
// Запуск: npm run icon
// Рендерит SVG сам Electron в невидимом окне, поэтому дополнительные инструменты не нужны.
import { app, BrowserWindow, nativeImage } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const buildDir = fileURLToPath(new URL('../build/', import.meta.url))
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
/** Размеры до этого включительно снимаются с варианта «small» исходника (класс <body>), большие — с «full».
 *  В мелком варианте знак крупнее и линии толще: иначе на 16…24 px линии тоньше пикселя и знак расплывается. */
const SMALL_UNTIL = 32
const SIZE = 512

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Формат ICO: заголовок, каталог из 16-байтовых записей и PNG-данные подряд. */
function buildIco(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // reserved
  header.writeUInt16LE(1, 2) // 1 — иконка
  header.writeUInt16LE(images.length, 4)

  const directory = Buffer.alloc(16 * images.length)
  let offset = header.length + directory.length
  images.forEach(({ size, png }, index) => {
    const entry = index * 16
    directory.writeUInt8(size >= 256 ? 0 : size, entry) // 0 означает 256
    directory.writeUInt8(size >= 256 ? 0 : size, entry + 1)
    directory.writeUInt8(0, entry + 2) // палитра не используется
    directory.writeUInt8(0, entry + 3) // reserved
    directory.writeUInt16LE(1, entry + 4) // color planes
    directory.writeUInt16LE(32, entry + 6) // бит на пиксель
    directory.writeUInt32LE(png.length, entry + 8)
    directory.writeUInt32LE(offset, entry + 12)
    offset += png.length
  })
  return Buffer.concat([header, directory, ...images.map((image) => image.png)])
}

/**
 * Показывает в окне один вариант исходника и снимает его как квадрат 512×512.
 * variant — класс <body>: full или small.
 */
async function captureVariant(win, svg, variant, scratchDir) {
  // overflow:hidden — обязательно: рисунок на несколько пикселей выше строки, и без этого в окне
  // появляются полосы прокрутки, которые попадают в кадр серой полосой по правому и нижнему краю.
  const html = `<!doctype html><html><body class="${variant}" style="margin:0;overflow:hidden;background:transparent">${svg}</body></html>`
  // Страница — файлом, а не data-ссылкой: исходник с встроенной картинкой длинный.
  const page = path.join(scratchDir, `icon-${variant}.html`)
  writeFileSync(page, html)
  await win.loadFile(page)

  // Даём рендеру время на первый кадр offscreen-рендера.
  await sleep(1500)

  // Полос прокрутки на странице быть не должно: их дорожка остаётся на иконке серой полосой с края.
  const viewport = await win.webContents.executeJavaScript(
    '({ width: window.innerWidth, clientWidth: document.documentElement.clientWidth, height: window.innerHeight, clientHeight: document.documentElement.clientHeight })'
  )
  if (viewport.clientWidth !== viewport.width || viewport.clientHeight !== viewport.height) {
    throw new Error(
      `Вариант «${variant}»: в невидимом окне есть полоса прокрутки (${viewport.clientWidth}×${viewport.clientHeight} из ${viewport.width}×${viewport.height}) — она попадёт в иконку`
    )
  }

  const pageImage = await win.webContents.capturePage()
  if (pageImage.isEmpty()) throw new Error(`Вариант «${variant}»: не удалось получить изображение из offscreen-окна`)

  const source = pageImage.getSize()
  const icon = source.width === SIZE ? pageImage : pageImage.resize({ width: SIZE, height: SIZE, quality: 'best' })

  // Все четыре угла должны быть прозрачными: фон скруглённого квадрата не должен сняться,
  // а по краям не должно быть ничего постороннего.
  const bitmap = icon.toBitmap()
  const alphaAt = (x, y) => bitmap[(y * SIZE + x) * 4 + 3]
  if ([[0, 0], [SIZE - 1, 0], [0, SIZE - 1], [SIZE - 1, SIZE - 1]].some(([x, y]) => alphaAt(x, y) !== 0)) {
    throw new Error(`Вариант «${variant}»: угол иконки не прозрачен — в кадр попал фон или полоса прокрутки`)
  }

  // На иконке должен быть рисунок, а не один фон: непрозрачных точек, отличающихся от самого частого цвета,
  // нужно заметно больше одного процента.
  const colors = new Map()
  for (let p = 0; p < bitmap.length; p += 4) {
    if (bitmap[p + 3] === 0) continue
    const key = (bitmap[p] << 16) | (bitmap[p + 1] << 8) | bitmap[p + 2]
    colors.set(key, (colors.get(key) ?? 0) + 1)
  }
  const [dominant] = [...colors.entries()].sort((a, b) => b[1] - a[1])[0] ?? [0, 0]
  const channels = [(dominant >> 16) & 255, (dominant >> 8) & 255, dominant & 255]
  let drawn = 0
  for (let p = 0; p < bitmap.length; p += 4) {
    if (bitmap[p + 3] === 0) continue
    if (channels.some((value, index) => Math.abs(bitmap[p + index] - value) > 24)) drawn++
  }
  if (drawn < SIZE * SIZE * 0.01) {
    throw new Error(`Вариант «${variant}»: на иконке нет рисунка — только фон (${drawn} отличающихся точек)`)
  }
  return icon
}

async function main() {
  // Служебные данные Electron — во временную папку, чтобы не трогать профиль настоящего приложения.
  const scratchDir = path.join(app.getPath('temp'), 'good-store-master-icon-gen')
  mkdirSync(scratchDir, { recursive: true })
  app.setPath('userData', scratchDir)

  await app.whenReady()

  const svg = readFileSync(path.join(buildDir, 'icon.svg'), 'utf8')
  // Одно окно на оба варианта. Второе невидимое прозрачное окно, созданное сразу после закрытия первого,
  // в Electron периодически не загружает страницу (ERR_FAILED) и может уронить процесс.
  const win = new BrowserWindow({
    show: false,
    width: SIZE,
    height: SIZE,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true }
  })
  let png
  try {
    const full = (await captureVariant(win, svg, 'full', scratchDir)).toPNG()
    png = { full, small: (await captureVariant(win, svg, 'small', scratchDir)).toPNG() }
  } finally {
    win.destroy()
  }

  writeFileSync(path.join(buildDir, 'icon.png'), png.full)
  const images = ICO_SIZES.map((size) => ({
    size,
    png: nativeImage
      .createFromBuffer(size > SMALL_UNTIL ? png.full : png.small)
      .resize({ width: size, height: size, quality: 'best' })
      .toPNG()
  }))
  writeFileSync(path.join(buildDir, 'icon.ico'), buildIco(images))

  const smallSizes = ICO_SIZES.filter((size) => size <= SMALL_UNTIL)
  console.log(
    `Готово: icon.png (512×512) и icon.ico (${ICO_SIZES.join(', ')}) в ${buildDir}; варианты ${smallSizes.join(', ')} px — с мелкого варианта исходника`
  )
}

main()
  .then(() => app.quit())
  .catch((err) => {
    console.error('Не удалось сгенерировать иконки:', err)
    // app.exit, а не quit с process.exitCode: иначе сборка получает код 0 и не замечает неудачу.
    app.exit(1)
  })
