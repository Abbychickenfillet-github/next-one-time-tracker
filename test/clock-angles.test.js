import {
  getTargetAngles,
  introProgress,
  introAngles,
  createTickState,
  tickAngle,
} from '../lib/clock-angles.js'

describe('getTargetAngles', () => {
  test('3:00:00 時針 90 度、分針與秒針 0 度', () => {
    expect(getTargetAngles(new Date(2026, 10, 21, 3, 0, 0, 0))).toEqual({
      hour: 90,
      minute: 0,
      second: 0,
    })
  })

  test('15:30:30.500 三根針都帶入下一級的小數', () => {
    const a = getTargetAngles(new Date(2026, 10, 21, 15, 30, 30, 500))
    expect(a.second).toBeCloseTo(183, 3)
    expect(a.minute).toBeCloseTo(183.05, 3)
    expect(a.hour).toBeCloseTo(105.2542, 3)
  })

  test('午夜前後時針角度連續：23:59:59.999 ≈ 360、00:00:00 = 0', () => {
    expect(
      getTargetAngles(new Date(2026, 10, 21, 23, 59, 59, 999)).hour
    ).toBeCloseTo(360, 3)
    expect(getTargetAngles(new Date(2026, 10, 22, 0, 0, 0, 0)).hour).toBe(0)
  })
})

describe('introProgress', () => {
  test('剛開始為 0，過一半為 0.5，超過時間夾在 1', () => {
    expect(introProgress(0, false)).toBe(0)
    expect(introProgress(1100, false)).toBe(0.5)
    expect(introProgress(5000, false)).toBe(1)
  })

  test('prefers-reduced-motion 時直接為 1', () => {
    expect(introProgress(0, true)).toBe(1)
  })
})

describe('introAngles', () => {
  const zero = { hour: 0, minute: 0, second: 0 }

  test('progress 1 時與目標完全相等', () => {
    const target = { hour: 105.25, minute: 183.05, second: 183 }
    expect(introAngles(target, 1)).toEqual(target)
  })

  test('progress 0 時三根針都在 12 點（0 度），不管目標在哪', () => {
    const target = { hour: 105.25, minute: 183.05, second: 183 }
    expect(introAngles(target, 0)).toEqual({ hour: 0, minute: 0, second: 0 })
  })

  test('progress 0.5 時往「目標 + 多轉的圈數（時針 1、分針 5、秒針 12）」走了 96.875%', () => {
    const a = introAngles(zero, 0.5)
    expect(a.hour).toBeCloseTo(348.75, 3)
    expect(a.minute).toBeCloseTo(1743.75, 3)
    expect(a.second).toBeCloseTo(4185, 3)
  })
})

describe('tickAngle', () => {
  test('59 秒走到 0 秒時接著往前，不倒轉', () => {
    const state = createTickState()
    expect([57, 58, 59, 0, 1].map((s) => tickAngle(state, s))).toEqual([
      342, 348, 354, 360, 366,
    ])
  })

  test('跳秒（分頁在背景）只往前補，不多轉整圈；跨過 0 秒才加一圈', () => {
    const state = createTickState()
    expect([10, 40, 5].map((s) => tickAngle(state, s))).toEqual([60, 240, 390])
  })
})
