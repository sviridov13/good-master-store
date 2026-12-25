'use strict'
/**
 * Утилиты для хуков electron-builder: готовят нативный модуль sqlite3 к сборке
 * под целевую платформу.
 *
 * sqlite3 поставляет готовые бинарники (N-API, подходят для любой версии Electron) через
 * prebuild-install, но кладёт их в один и тот же файл build/Release/node_sqlite3.node.
 * Поэтому при кросс-сборке (например, Windows-установщик собирается на macOS) бинарник
 * на время сборки заменяется целевым, а после — возвращается хостовым.
 */

const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const PROJECT_ROOT = path.resolve(__dirname, '../..')
const SQLITE3_DIR = path.join(PROJECT_ROOT, 'node_modules', 'sqlite3')
const BINDING = path.join(SQLITE3_DIR, 'build', 'Release', 'node_sqlite3.node')
const STASH_DIR = path.join(PROJECT_ROOT, 'node_modules', '.cache', 'good-store-master', 'sqlite3-bindings')

/** Arch из builder-util → имя архитектуры в именах пребилдов. */
const ARCH_NAMES = { 0: 'ia32', 1: 'x64', 3: 'arm64' }

const PE_MACHINE = { 0x014c: 'ia32', 0x8664: 'x64', 0xaa64: 'arm64' }
const MACHO_CPU_TYPE = { 0x01000007: 'x64', 0x0100000c: 'arm64' }
const ELF_MACHINE = { 3: 'ia32', 62: 'x64', 183: 'arm64' }

const log = (message) => console.log(`[sqlite3] ${message}`)

/** Universal-бинарник подходит под любую архитектуру своей платформы. */
const isSameTarget = (a, b) =>
  Boolean(
    a &&
      b &&
      a.platform === b.platform &&
      (a.arch === b.arch || a.arch === 'universal' || b.arch === 'universal')
  )

const hostTarget = () => ({ platform: process.platform, arch: process.arch })

/** Целевая платформа сборки из контекста хука electron-builder (null — архитектура без пребилдов). */
function targetFromContext(context) {
  const arch = ARCH_NAMES[context.arch]
  return arch ? { platform: context.electronPlatformName, arch } : null
}

const MACHO_MAGIC_64 = 0xfeedfacf
const MACHO_FAT_MAGIC = 0xcafebabe

/** Определяет по заголовку файла, для какой платформы собран нативный модуль. */
function detectBinding(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const head = Buffer.alloc(64)
    fs.readSync(fd, head, 0, head.length, 0)

    // Windows: заголовок DOS «MZ», смещение PE-заголовка — в e_lfanew.
    if (head.toString('latin1', 0, 2) === 'MZ') {
      const coff = Buffer.alloc(6)
      fs.readSync(fd, coff, 0, coff.length, head.readUInt32LE(0x3c))
      const arch = PE_MACHINE[coff.readUInt16LE(4)]
      return arch ? { platform: 'win32', arch } : null
    }

    // macOS: порядок байтов в Mach-O свой у каждого файла.
    const magicLE = head.readUInt32LE(0)
    const magicBE = head.readUInt32BE(0)
    if (magicLE === MACHO_MAGIC_64 || magicBE === MACHO_MAGIC_64) {
      const cpuType = magicLE === MACHO_MAGIC_64 ? head.readUInt32LE(4) : head.readUInt32BE(4)
      const arch = MACHO_CPU_TYPE[cpuType]
      return arch ? { platform: 'darwin', arch } : null
    }
    if (magicLE === MACHO_FAT_MAGIC || magicBE === MACHO_FAT_MAGIC) {
      return { platform: 'darwin', arch: 'universal' }
    }

    // Linux: ELF, порядок байтов указан в поле EI_DATA (1 — LE, 2 — BE).
    if (head.toString('latin1', 0, 4) === '\x7fELF') {
      const machine = head[5] === 2 ? head.readUInt16BE(18) : head.readUInt16LE(18)
      const arch = ELF_MACHINE[machine]
      return arch ? { platform: 'linux', arch } : null
    }
    return null
  } finally {
    fs.closeSync(fd)
  }
}

const currentBinding = () => (fs.existsSync(BINDING) ? detectBinding(BINDING) : null)

const stashPath = (target) => path.join(STASH_DIR, `${target.platform}-${target.arch}`, 'node_sqlite3.node')

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(from, to)
}

/** Скачивает готовый бинарник sqlite3 для платформы через prebuild-install (из зависимостей sqlite3). */
function installPrebuild(target, attempts = 4) {
  const bin = require.resolve('prebuild-install/bin.js', { paths: [SQLITE3_DIR] })
  const args = [bin, '--runtime', 'napi', '--platform', target.platform, '--arch', target.arch]
  for (let attempt = 1; ; attempt++) {
    try {
      execFileSync(process.execPath, args, { cwd: SQLITE3_DIR, stdio: 'inherit' })
      return
    } catch (err) {
      if (attempt >= attempts) {
        throw new Error(
          `Не удалось получить бинарник sqlite3 для ${target.platform}-${target.arch}: ${err.message}`
        )
      }
      log(`попытка ${attempt} из ${attempts} не удалась, повторяю…`)
    }
  }
}

/** Сохраняет копию хостового бинарника, чтобы его можно было вернуть без сети. */
function rememberHostBinding() {
  const host = hostTarget()
  if (fs.existsSync(stashPath(host)) || !fs.existsSync(BINDING)) return
  if (isSameTarget(detectBinding(BINDING), host)) copyFile(BINDING, stashPath(host))
}

/** Делает так, чтобы в build/Release лежал бинарник для целевой платформы. */
function useBinding(target) {
  if (isSameTarget(currentBinding(), target)) return

  const stashed = stashPath(target)
  if (fs.existsSync(stashed)) {
    log(`использую сохранённый бинарник ${target.platform}-${target.arch}`)
    copyFile(stashed, BINDING)
    return
  }
  log(`скачиваю бинарник для ${target.platform}-${target.arch}`)
  installPrebuild(target)
  copyFile(BINDING, stashed)
}

/** Вызывается из beforePack. */
function prepareBinding(context) {
  const target = targetFromContext(context)
  if (!target) return
  rememberHostBinding()
  useBinding(target)
}

/** Возвращает хостовый бинарник на место. Вызывается из afterPack. */
function restoreBinding() {
  const host = hostTarget()
  rememberHostBinding()
  if (isSameTarget(currentBinding(), host)) return
  useBinding(host)
  log(`хостовый бинарник ${host.platform}-${host.arch} возвращён на место`)
}

module.exports = {
  BINDING,
  detectBinding,
  prepareBinding,
  restoreBinding
}
