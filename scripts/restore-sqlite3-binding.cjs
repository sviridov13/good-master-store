'use strict'
/**
 * Страховка на случай, если кросс-сборка была прервана между beforePack и afterPack
 * и в node_modules/sqlite3 остался «чужой» бинарник: тогда `npm run dev` падает
 * с невнятной ошибкой dlopen. Запускается перед dev/preview и молчит, если всё в порядке.
 */
const { restoreBinding } = require('./lib/sqlite3-binding.cjs')

restoreBinding()
