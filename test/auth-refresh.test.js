// ========================================
// 測試：lib/auth-refresh.js（前端：Access Token 過期時自動換發）
// ========================================
// 重點：同一時間只送一個換發請求、失敗後冷卻、409 視為「可以重送原請求」
import { jest } from '@jest/globals'

const { refreshOnce, resetRefreshState, shouldTryRefresh, FAIL_COOLDOWN_MS } =
  await import('../lib/auth-refresh.js')

// 假的 fetch 回應：只需要 ok 與 status 兩個欄位
const reply = (status) => ({ ok: status >= 200 && status < 300, status })

beforeEach(() => {
  resetRefreshState() // 清掉模組裡記住的狀態（進行中的換發、失敗時間）
  global.fetch = jest.fn() // 每個測試用全新的假 fetch
})

afterEach(() => {
  jest.restoreAllMocks() // 還原被 spyOn 改過的東西（例如 Date.now）
})

describe('refreshOnce', () => {
  test('換發成功（200）→ true，並對 /auth/refresh 發出 POST（帶 cookie）', async () => {
    global.fetch.mockResolvedValue(reply(200))

    expect(await refreshOnce()).toBe(true)

    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toEndWith('/auth/refresh')
    expect(options).toMatchObject({ method: 'POST', credentials: 'include' })
  })

  test('同時呼叫多次，只會送出一個換發請求，大家共用同一個結果', async () => {
    global.fetch.mockResolvedValue(reply(200))

    const results = await Promise.all([
      refreshOnce(),
      refreshOnce(),
      refreshOnce(),
    ])

    expect(results).toEqual([true, true, true])
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  test('409（別的分頁剛換發完）→ true，呼叫者應該重送原請求', async () => {
    global.fetch.mockResolvedValue(reply(409))
    expect(await refreshOnce()).toBe(true)
  })

  test('401 → false，並進入冷卻：冷卻期間不再送請求', async () => {
    global.fetch.mockResolvedValue(reply(401))

    expect(await refreshOnce()).toBe(false)
    expect(await refreshOnce()).toBe(false) // 冷卻中，直接回 false
    expect(global.fetch).toHaveBeenCalledTimes(1) // 第二次沒有送請求
  })

  test('冷卻時間過後可以再嘗試', async () => {
    global.fetch.mockResolvedValue(reply(401))
    await refreshOnce() // 第一次失敗，記下失敗時間

    // 把「現在」往後撥到冷卻結束之後
    const realNow = Date.now()
    jest.spyOn(Date, 'now').mockReturnValue(realNow + FAIL_COOLDOWN_MS + 1)
    global.fetch.mockResolvedValue(reply(200))

    expect(await refreshOnce()).toBe(true)
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  test('網路錯誤 → false，但不進冷卻（網路恢復後下一次還能再試）', async () => {
    global.fetch.mockRejectedValueOnce(new Error('network down'))
    expect(await refreshOnce()).toBe(false)

    global.fetch.mockResolvedValue(reply(200))
    expect(await refreshOnce()).toBe(true) // 立刻再試也會真的送出
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })
})

describe('shouldTryRefresh', () => {
  test('一般 API 遇到 401 要換發', () => {
    expect(shouldTryRefresh('/api/timelog')).toBe(true)
    expect(shouldTryRefresh('http://localhost:3001/api/auth/check')).toBe(true)
  })

  test('換發本身與登入的 401 不要換發（避免無限遞迴、帳密錯誤不是 token 過期）', () => {
    expect(shouldTryRefresh('/api/auth/refresh')).toBe(false)
    expect(shouldTryRefresh('/api/auth/local/login')).toBe(false)
    expect(shouldTryRefresh('/api/auth/google/login')).toBe(false)
  })

  test('沒有網址就不處理', () => {
    expect(shouldTryRefresh(undefined)).toBe(false)
  })
})
