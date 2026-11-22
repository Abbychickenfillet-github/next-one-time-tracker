'use client'
import { useEffect, useRef } from 'react'

// 開場：三根指針從 12 點高速轉到「現在的時間」，時針多轉 1 圈、分針 5 圈、秒針 12 圈
const INTRO_MS = 2200
const INTRO_SPINS = { hour: 1, minute: 5, second: 12 }
// 每秒一格的回彈曲線
const TICK_TRANSITION = 'transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1)'

const easeOutExpo = (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p))
const pad = (n) => String(n).padStart(2, '0')

/**
 * 直接寫 ref.style，不走 React state，避免每幀 re-render。
 * mode: 'tick' 每秒一格 | 'sweep' 連續滑動
 * 指針 SSR 時停在 12 點，mount 後才開始動，所以不會有 hydration 時間不一致。
 */
export function useClockHands({ mode }) {
  const hourRef = useRef(null)
  const minuteRef = useRef(null)
  const secondRef = useRef(null)
  const readoutRef = useRef(null)
  const modeRef = useRef(mode)

  useEffect(() => {
    modeRef.current = mode
  }, [mode])

  useEffect(() => {
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches
    const start = performance.now()
    let raf = 0
    let lastMode = null
    let lastSec = null
    let secOffset = 0

    const set = (el, deg, transition = 'none') => {
      if (!el) return
      el.style.transition = transition
      el.style.transform = `rotate(${deg}deg)`
    }

    const frame = (now) => {
      const d = new Date()
      const s = d.getSeconds()
      const secF = s + d.getMilliseconds() / 1000
      const minF = d.getMinutes() + secF / 60
      const hourF = (d.getHours() % 12) + minF / 60
      const target = { hour: hourF * 30, minute: minF * 6, second: secF * 6 }

      const p = reduced ? 1 : Math.min((now - start) / INTRO_MS, 1)

      if (p < 1) {
        const left = 1 - easeOutExpo(p)
        set(hourRef.current, target.hour + left * 360 * INTRO_SPINS.hour)
        set(minuteRef.current, target.minute + left * 360 * INTRO_SPINS.minute)
        set(secondRef.current, target.second + left * 360 * INTRO_SPINS.second)
      } else {
        const currentMode = modeRef.current
        if (currentMode !== lastMode) {
          lastMode = currentMode
          lastSec = null
          secOffset = 0
        }

        if (currentMode === 'sweep') {
          set(hourRef.current, target.hour)
          set(minuteRef.current, target.minute)
          set(secondRef.current, target.second)
        } else if (s !== lastSec) {
          // tick：只在秒數變動時寫入；秒針用累加角度，避免 59→0 倒轉一圈
          if (lastSec !== null && s < lastSec) secOffset += 360
          lastSec = s
          set(hourRef.current, target.hour)
          set(minuteRef.current, target.minute)
          set(
            secondRef.current,
            s * 6 + secOffset,
            reduced ? 'none' : TICK_TRANSITION
          )
        }
      }

      if (readoutRef.current) {
        const text = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(s)}`
        if (readoutRef.current.textContent !== text) {
          readoutRef.current.textContent = text
        }
      }

      raf = requestAnimationFrame(frame)
    }

    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  return { hourRef, minuteRef, secondRef, readoutRef }
}
