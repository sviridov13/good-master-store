import zlib from 'node:zlib'

/** Файл, который кладут в архив. */
export interface ZipEntry {
  /** Путь внутри архива: части через «/», без «..». */
  name: string
  data: Buffer
  modified: Date
}

/** Архив без zip64: всё должно помещаться в четыре байта размера. */
const MAX_ZIP_SIZE = 0xffffffff
const UTF8_NAMES = 0x0800
const METHOD_STORED = 0
const METHOD_DEFLATE = 8

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let byte = 0; byte < 256; byte++) {
    let value = byte
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    table[byte] = value >>> 0
  }
  return table
})()

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

/** Локальное время в полях MS-DOS — их понимают все распаковщики. */
function dosDateTime(date: Date): { time: number; date: number } {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const year = Math.max(1980, date.getFullYear())
  return { time, date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate() }
}

const tooLarge = (): Error => new Error('Архив слишком велик — резервная копия не создана')

/**
 * Собирает zip-архив в памяти без внешних библиотек. Имена — в UTF-8, содержимое сжимается
 * deflate, а если сжатие не помогает (данные уже сжаты) — лежит как есть.
 */
export function createZip(entries: ZipEntry[]): Buffer {
  const parts: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const deflated = zlib.deflateRawSync(entry.data, { level: 9 })
    const packed = deflated.length < entry.data.length
    const content = packed ? deflated : entry.data
    if (entry.data.length > MAX_ZIP_SIZE || content.length > MAX_ZIP_SIZE) throw tooLarge()

    const crc = crc32(entry.data)
    const { time, date } = dosDateTime(entry.modified)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(UTF8_NAMES, 6)
    local.writeUInt16LE(packed ? METHOD_DEFLATE : METHOD_STORED, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(content.length, 18)
    local.writeUInt32LE(entry.data.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)

    const header = Buffer.alloc(46)
    header.writeUInt32LE(0x02014b50, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(20, 6)
    header.writeUInt16LE(UTF8_NAMES, 8)
    header.writeUInt16LE(packed ? METHOD_DEFLATE : METHOD_STORED, 10)
    header.writeUInt16LE(time, 12)
    header.writeUInt16LE(date, 14)
    header.writeUInt32LE(crc, 16)
    header.writeUInt32LE(content.length, 20)
    header.writeUInt32LE(entry.data.length, 24)
    header.writeUInt16LE(name.length, 28)
    header.writeUInt32LE(offset, 42)

    parts.push(local, name, content)
    central.push(header, name)
    offset += local.length + name.length + content.length
    if (offset > MAX_ZIP_SIZE) throw tooLarge()
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, ...central, end])
}
