'use strict'
const { prepareBinding } = require('./lib/sqlite3-binding.cjs')

/** electron-builder: подменяет нативный модуль sqlite3 под целевую платформу сборки. */
module.exports = async function beforePack(context) {
  prepareBinding(context)
}
