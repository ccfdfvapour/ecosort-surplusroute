import { useEffect, useRef, useState } from 'react'

export const HOUR = 3_600_000

export const number = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(n)

export function timeLeft(date: string, now: number) {
  const mins = Math.max(0, Math.floor((new Date(date).getTime() - now) / 60000))
  return mins === 0 ? 'Expired' : mins < 60 ? `${mins}m left` : `${Math.floor(mins / 60)}h ${mins % 60}m left`
}

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Eased count-up used by headline metrics. Animates from the previous value to the new one. */
export function useCountUp(target: number, ms = 900) {
  const [value, setValue] = useState(0)
  const cur = useRef(0)
  useEffect(() => {
    if (reducedMotion()) { setValue(target); cur.current = target; return }
    const start = performance.now(), a = cur.current, b = target
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms), eased = 1 - Math.pow(1 - k, 3)
      const next = a + (b - a) * eased
      cur.current = next
      setValue(next)
      if (k < 1) raf = requestAnimationFrame(tick)
      else cur.current = b
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return value
}

export function Count({ value, whole = false }: { value: number; whole?: boolean }) {
  const v = useCountUp(value)
  const settled = Math.abs(v - value) < 1e-6
  return <>{whole || !settled ? number(Math.round(v * (whole ? 1 : 10)) / (whole ? 1 : 10)) : number(value)}</>
}
