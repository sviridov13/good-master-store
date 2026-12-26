import sqlite3 from 'sqlite3'

export interface QueryResult {
  lastID: number
  changes: number
}

/** Методы, доступные внутри транзакции. */
export interface RawQueries {
  exec(sql: string): Promise<void>
  run(sql: string, params?: unknown[]): Promise<QueryResult>
  get<T>(sql: string, params?: unknown[]): Promise<T | undefined>
  all<T>(sql: string, params?: unknown[]): Promise<T[]>
}

/**
 * Тонкая Promise-обёртка над sqlite3.
 *
 * Соединение одно, поэтому все запросы проходят через общую очередь: пока выполняется
 * транзакция, никакой другой запрос не вклинится между её операторами.
 */
export class Database implements RawQueries {
  private readonly handle: sqlite3.Database
  private queue: Promise<unknown> = Promise.resolve()

  constructor(file: string) {
    this.handle = new sqlite3.Database(file)
  }

  exec(sql: string): Promise<void> {
    return this.enqueue(() => this.execNow(sql))
  }

  run(sql: string, params: unknown[] = []): Promise<QueryResult> {
    return this.enqueue(() => this.runNow(sql, params))
  }

  get<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    return this.enqueue(() => this.getNow<T>(sql, params))
  }

  all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.enqueue(() => this.allNow<T>(sql, params))
  }

  /** Выполняет fn как одну транзакцию: ошибка внутри откатывает всё. */
  transaction<T>(fn: (tx: RawQueries) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      await this.execNow('BEGIN IMMEDIATE')
      try {
        const result = await fn(this.rawQueries())
        await this.execNow('COMMIT')
        return result
      } catch (err) {
        await this.execNow('ROLLBACK').catch(() => undefined)
        throw err
      }
    })
  }

  close(): Promise<void> {
    return this.enqueue(
      () =>
        new Promise<void>((resolve, reject) => {
          this.handle.close((err) => (err ? reject(err) : resolve()))
        })
    )
  }

  private rawQueries(): RawQueries {
    // Параметры необязательные, как у публичных методов, — внутри они всегда приходят как массив.
    return {
      exec: (sql) => this.execNow(sql),
      run: (sql, params = []) => this.runNow(sql, params),
      get: <T>(sql: string, params: unknown[] = []) => this.getNow<T>(sql, params),
      all: <T>(sql: string, params: unknown[] = []) => this.allNow<T>(sql, params)
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task)
    this.queue = result.catch(() => undefined)
    return result
  }

  private execNow(sql: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.handle.exec(sql, (err) => (err ? reject(err) : resolve()))
    })
  }

  private runNow(sql: string, params: unknown[]): Promise<QueryResult> {
    return new Promise<QueryResult>((resolve, reject) => {
      this.handle.run(sql, params, function (this: sqlite3.RunResult, err: Error | null) {
        if (err) reject(err)
        else resolve({ lastID: this.lastID, changes: this.changes })
      })
    })
  }

  private getNow<T>(sql: string, params: unknown[]): Promise<T | undefined> {
    return new Promise<T | undefined>((resolve, reject) => {
      this.handle.get(sql, params, (err: Error | null, row: T | undefined) => {
        if (err) reject(err)
        else resolve(row)
      })
    })
  }

  private allNow<T>(sql: string, params: unknown[]): Promise<T[]> {
    return new Promise<T[]>((resolve, reject) => {
      this.handle.all(sql, params, (err: Error | null, rows: T[]) => {
        if (err) reject(err)
        else resolve(rows ?? [])
      })
    })
  }
}
