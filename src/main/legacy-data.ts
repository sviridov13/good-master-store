import fs from 'node:fs'
import path from 'node:path'
import sqlite3 from 'sqlite3'

/** Отметка в папке данных: база из прежней версии приложения уже перенесена. */
const IMPORT_MARKER = '.imported-from-legacy'

/**
 * Создаёт копию базы в новом файле командой `VACUUM INTO`.
 *
 * Копия согласована и включает ещё не дописанные до основного файла данные (WAL),
 * а источник открывается только на чтение — его можно копировать, даже если он
 * в этот момент открыт другим процессом.
 */
function snapshotDatabase(source: string, target: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(source, sqlite3.OPEN_READONLY, (openError) => {
      if (openError) {
        reject(openError)
        return
      }
      db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`, (copyError) => {
        db.close(() => (copyError ? reject(copyError) : resolve()))
      })
    })
  })
}

/**
 * При переименовании приложения поменялось расположение базы данных. Если в новом месте
 * базы ещё нет, а в прежнем она есть — переносит её, чтобы введённые заказы не пропали.
 *
 * Прежняя база остаётся на месте без изменений. Повторно перенос не выполняется
 * (даже если новую базу удалить) — об этом говорит файл-отметка в папке данных.
 *
 * @returns true, если база была перенесена.
 */
export async function adoptLegacyDatabase(legacyFile: string, dataDir: string, dbFile: string): Promise<boolean> {
  const target = path.join(dataDir, dbFile)
  const marker = path.join(dataDir, IMPORT_MARKER)
  if (fs.existsSync(target) || fs.existsSync(marker) || !fs.existsSync(legacyFile)) return false

  fs.mkdirSync(dataDir, { recursive: true })
  try {
    await snapshotDatabase(legacyFile, target)
  } catch (err) {
    // Недописанную копию убираем, чтобы приложение не попыталось её открыть.
    fs.rmSync(target, { force: true })
    throw err
  }
  fs.writeFileSync(marker, `База данных перенесена из ${legacyFile}\n`)
  return true
}
