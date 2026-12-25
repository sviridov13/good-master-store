'use strict'
const { restoreBinding } = require('./lib/sqlite3-binding.cjs')

/** electron-builder: возвращает хостовый бинарник sqlite3 на место после упаковки. */
module.exports = async function afterPack() {
  restoreBinding()
}
