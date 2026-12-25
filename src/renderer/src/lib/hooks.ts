import { useEffect, useState } from 'react'

/** Возвращает value с задержкой: удобно, чтобы не слать запрос на каждый нажатый символ. */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])

  return debounced
}
