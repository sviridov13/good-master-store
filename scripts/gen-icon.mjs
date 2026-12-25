// Генерирует иконки приложения из build/icon.svg:
//   build/icon.png — 512×512 (macOS, Linux)
//   build/icon.ico — 16…256 px (Windows)
//
// Запуск: npm run icon
// Рендерит SVG сам Electron в невидимом окне, поэтому дополнительные инструменты не нужны.
import { app, BrowserWindow, nativeImage } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const buildDir = fileURLToPath(new URL('../build/', import.meta.url))
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]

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

async function main() {
  // Служебные данные Electron — во временную папку, чтобы не трогать профиль настоящего приложения.
  const scratchDir = path.join(app.getPath('temp'), 'good-store-master-icon-gen')
  mkdirSync(scratchDir, { recursive: true })
  app.setPath('userData', scratchDir)

  await app.whenReady()

  const svg = readFileSync(path.join(buildDir, 'icon.svg'), 'utf8')
  const html = `<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`
  const win = new BrowserWindow({
    show: false,
    width: 512,
    height: 512,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: { offscreen: true }
  })
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)

  // Даём рендеру время на первый кадр offscreen-рендера.
  await sleep(1500)

  const pageImage = await win.webContents.capturePage()
  if (pageImage.isEmpty()) throw new Error('Не удалось получить изображение из offscreen-окна')

  const source = pageImage.getSize()
  const icon = source.width === 512 ? pageImage : pageImage.resize({ width: 512, height: 512, quality: 'best' })

  // Угловой пиксель должен быть прозрачным — иначе фон снялся непрозрачным.
  if (icon.toBitmap()[3] !== 0) throw new Error('Угол иконки не прозрачен — offscreen-рендер снял фон')

  writeFileSync(path.join(buildDir, 'icon.png'), icon.toPNG())
  const images = ICO_SIZES.map((size) => ({
    size,
    png: nativeImage
      .createFromBuffer(icon.toPNG())
      .resize({ width: size, height: size, quality: 'best' })
      .toPNG()
  }))
  writeFileSync(path.join(buildDir, 'icon.ico'), buildIco(images))

  console.log(`Готово: icon.png (512×512) и icon.ico (${ICO_SIZES.join(', ')}) в ${buildDir}`)
}

main()
  .catch((err) => {
    console.error('Не удалось сгенерировать иконки:', err)
    process.exitCode = 1
  })
  .finally(() => app.quit())
