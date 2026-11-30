// ========================================
// 測試：POST /api/auth/refresh（app/(api)/api/auth/refresh/route.js）
// ========================================
// 重點：狀態碼的對應，以及什麼情況要刪 cookie
// HTTP 狀態碼：200 OK 成功；401 Unauthorized（未授權）要重新登入；
// 409 Conflict（衝突）剛被另一個請求換掉，重送即可；500 Internal Server Error 伺服器意外錯誤
// 這裡把 Next.js、回應函式、換發流程都換成假的，只檢查路由自己的判斷
import { jest } from '@jest/globals'

// ---------- 假的 Next.js 物件 ----------
const cookieStore = { get: jest.fn() }
jest.unstable_mockModule('next/headers', () => ({
  cookies: jest.fn(async () => cookieStore),
}))
jest.unstable_mockModule('next/server', () => ({ NextResponse: {} }))

// ---------- 假的回應函式：回傳 { type, data, status }，方便檢查 ----------
jest.unstable_mockModule('@/lib/utils.js', () => ({
  successResponse: (res, data) => ({ type: 'success', data, status: 200 }),
  errorResponse: (res, error, status = 200) => ({
    type: 'error',
    message: error.message,
    status,
  }),
}))

// ---------- 假的換發流程與 cookie 函式 ----------
const refreshLoginSession = jest.fn()
const clearRefreshCookie = jest.fn(async () => undefined)
jest.unstable_mockModule('@/lib/auth-session', () => ({ refreshLoginSession }))
jest.unstable_mockModule('@/lib/refresh-token', () => ({
  REFRESH_COOKIE: 'REFRESH_TOKEN',
  clearRefreshCookie,
}))

const { POST } = await import('../app/(api)/api/auth/refresh/route.js')

// 假的請求：只需要 headers.get
const makeRequest = (userAgent = 'jest-agent') => ({
  headers: { get: (name) => (name === 'user-agent' ? userAgent : null) },
})

beforeEach(() => {
  jest.clearAllMocks()
  cookieStore.get.mockReturnValue({ value: 'refresh-token-plain' }) // 預設瀏覽器有帶 cookie
})

describe('POST /api/auth/refresh', () => {
  test('換發成功 → 200，並把 cookie 裡的 token 與 user-agent 交給換發流程', async () => {
    refreshLoginSession.mockResolvedValue({
      ok: true,
      userId: 'u1',
      familyId: 'f1',
    })

    const response = await POST(makeRequest('my-browser'))

    expect(response).toMatchObject({ type: 'success', status: 200 })
    expect(refreshLoginSession).toHaveBeenCalledWith(
      'refresh-token-plain',
      'my-browser'
    )
    expect(clearRefreshCookie).not.toHaveBeenCalled()
  })

  test.each(['invalid', 'expired', 'reused', 'user-disabled'])(
    '%s → 401，並刪掉沒用的 Refresh Token cookie',
    async (reason) => {
      refreshLoginSession.mockResolvedValue({ ok: false, reason })

      const response = await POST(makeRequest())

      expect(response).toMatchObject({ type: 'error', status: 401 })
      expect(clearRefreshCookie).toHaveBeenCalledTimes(1)
    }
  )

  test('沒有 Refresh Token（missing）→ 401，不需要刪 cookie（本來就沒有）', async () => {
    cookieStore.get.mockReturnValue(undefined)
    refreshLoginSession.mockResolvedValue({ ok: false, reason: 'missing' })

    const response = await POST(makeRequest())

    expect(response).toMatchObject({ type: 'error', status: 401 })
    expect(clearRefreshCookie).not.toHaveBeenCalled()
  })

  test('剛被另一個分頁換掉（recently-rotated）→ 409，而且不能刪 cookie（新的 cookie 正在路上）', async () => {
    refreshLoginSession.mockResolvedValue({
      ok: false,
      reason: 'recently-rotated',
    })

    const response = await POST(makeRequest())

    expect(response).toMatchObject({ type: 'error', status: 409 })
    expect(clearRefreshCookie).not.toHaveBeenCalled()
  })

  test('發生意外錯誤（例如資料庫掛了）→ 500，且錯誤訊息不含 token', async () => {
    refreshLoginSession.mockRejectedValue(
      new Error('db down: refresh-token-plain')
    )
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {}) // 不要讓錯誤訊息洗版

    const response = await POST(makeRequest())

    expect(response).toMatchObject({ type: 'error', status: 500 })
    // 只記錯誤名稱（Error），不記錯誤內容，所以日誌裡不會出現 token
    expect(JSON.stringify(spy.mock.calls)).not.toContain('refresh-token-plain')
    spy.mockRestore()
  })
})
