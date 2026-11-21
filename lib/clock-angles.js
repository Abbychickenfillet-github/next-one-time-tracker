// 時鐘指針角度的純函式：不碰 DOM、不碰 Date.now，方便用 Jest 測

// 開場動畫長度（毫秒）
export const INTRO_MS = 2200

// 開場時三根針多轉的圈數
const INTRO_SPINS = { hour: 1, minute: 5, second: 12 }

const easeOutExpo = (p) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p))

/**
 * 某個時間點三根針該指的角度（度，順時針，12 點為 0）。
 * 每一根都帶入下一級的小數，所以時針、分針是連續移動的。
 */
export function getTargetAngles(date) {
  const secF = date.getSeconds() + date.getMilliseconds() / 1000
  const minF = date.getMinutes() + secF / 60
  const hourF = (date.getHours() % 12) + minF / 60
  return { hour: hourF * 30, minute: minF * 6, second: secF * 6 }
}

/** 開場進度 0 到 1；減少動態效果時直接為 1（跳過開場）。 */
export function introProgress(elapsedMs, reduced) {
  if (reduced) return 1
  return Math.min(elapsedMs / INTRO_MS, 1)
}

/**
 * 開場期間的角度：從 12 點（0 度）出發，往「目標 + 多轉的圈數」衰減式地轉過去。
 * progress 為 1 時回傳目標本身（與多轉整圈的位置相同，但數字不同，
 * 所以呼叫端交接那一幀要關掉 transition，免得 CSS 倒轉回來）。
 */
export function introAngles(target, progress) {
  if (progress >= 1) return { ...target }
  const e = easeOutExpo(progress)
  return {
    hour: (target.hour + 360 * INTRO_SPINS.hour) * e,
    minute: (target.minute + 360 * INTRO_SPINS.minute) * e,
    second: (target.second + 360 * INTRO_SPINS.second) * e,
  }
}

export function createTickState() {
  return { lastSec: null, offset: 0 }
}

/**
 * tick 模式的秒針角度。秒數從 59 回到 0 時累加 360 度，
 * 讓 CSS transition 往前走而不是倒轉一圈。會修改 state。
 */
export function tickAngle(state, seconds) {
  if (state.lastSec !== null && seconds < state.lastSec) state.offset += 360
  state.lastSec = seconds
  return seconds * 6 + state.offset
}
