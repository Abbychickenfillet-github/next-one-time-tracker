'use client'
import { useEffect, useRef } from 'react'
import {
  getTargetAngles,
  introProgress,
  introAngles,
  createTickState,
  tickAngle,
} from '@/lib/clock-angles'

// 每秒一格的回彈曲線
const TICK_TRANSITION = 'transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1)'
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
    let introDone = false
    let tickState = createTickState()

    // 指針在 CSS 預設 visibility: hidden（hydrate 前不顯示 12 點的錯誤時間），第一次寫入才顯示
    const set = (el, deg, transition = 'none') => {
      if (!el) return
      el.style.visibility = 'visible'
      el.style.transition = transition
      el.style.transform = `rotate(${deg}deg)`
    }

    const frame = (now) => {
      const d = new Date()
      const s = d.getSeconds()
      const target = getTargetAngles(d)
      const p = introProgress(now - start, reduced)

      if (p < 1) {
        const a = introAngles(target, p)
        set(hourRef.current, a.hour)
        set(minuteRef.current, a.minute)
        set(secondRef.current, a.second)
      } else {
        // 開場結束的交接那一幀：角度從「多轉整圈的數字」換成真實角度，不能帶 transition，否則會倒轉
        const handoff = !introDone
        introDone = true
        const currentMode = modeRef.current
        if (currentMode !== lastMode) {
          lastMode = currentMode
          tickState = createTickState()
        }

        if (currentMode === 'sweep') {
          set(hourRef.current, target.hour)
          set(minuteRef.current, target.minute)
          set(secondRef.current, target.second)
        } else if (s !== tickState.lastSec) {
          // tick：只在秒數變動時寫入
          set(hourRef.current, target.hour)
          set(minuteRef.current, target.minute)
          set(
            secondRef.current,
            tickAngle(tickState, s),
            reduced || handoff ? 'none' : TICK_TRANSITION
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
