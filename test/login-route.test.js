// ========================================
// 測試：POST /api/auth/local/login（app/(api)/api/auth/local/login/route.js）
// ========================================
// 重點：登入失敗時 HTTP 狀態碼要語意正確（issue #23），成功時仍是 200 並發出 token
// HTTP 狀態碼：200 OK 成功；400 Bad Request 欄位格式錯；
// 401 Unauthorized 帳號或密碼不對；500 Internal Server Error 伺服器意外
// 這裡把 Next.js、回應函式、service、發 token 流程都換成假的，只檢查路由自己的判斷
import { jest } from '@jest/globals'

// ---------- 假的 Next.js 物件 ----------
// NextResponse.json(body, init)：回傳 { type: 'json', body, status }，方便檢查
jest.unstable_mockModule('next/server', () => ({
  NextResponse: {
    json: (body, init) => ({ type: 'json', body, status: init?.status }),
  },
}))
jest.unstable_mockModule('next/headers', () => ({ cookies: jest.fn() }))

// ---------- 假的回應函式：回傳 { type, message, status }，方便檢查 ----------
jest.unstable_mockModule('@/lib/utils.js', () => ({
  errorResponse: (res, error, status = 200) => ({
    type: 'error',
    message: error.message,
    status,
  }),
}))

// ---------- 假的 service 與發 token 流程 ----------
const login = jest.fn()
const startLoginSession = jest.fn(async () => undefined)
jest.unstable_mockModule('@/services/auth.service', () => ({ login }))
jest.unstable_mockModule('@/lib/auth-session', () => ({ startLoginSession }))

// lib/login-error 是純函式，直接用真的（這樣也順便驗證 route 有接對）
const { LOGIN_ERROR } = await import('../lib/login-error.js')
const { POST } = await import('../app/(api)/api/auth/local/login/route.js')

// 假的請求：route 只用到 json() 與 headers.get
const makeRequest = (userAgent = 'jest-agent') => ({
  json: async () => ({ email: 'a@example.invalid', password: 'x' }),
  headers: { get: (name) => (name === 'user-agent' ? userAgent : null) },
})

beforeEach(() => {
  jest.clearAllMocks()
})

describe('POST /api/auth/local/login', () => {
  test('登入成功 → 200，並用 userId 與 user-agent 發 Access Token 與 Refresh Token', async () => {
    login.mockResolvedValue({
      status: 'success',
      payload: { user: { user_id: 'u1' } },
    })

    const response = await POST(makeRequest('my-browser'))

    expect(response).toMatchObject({
      type: 'json',
      status: 200,
      body: { status: 'success' },
    })
    expect(startLoginSession).toHaveBeenCalledWith('u1', 'my-browser')
  })

  // test.each：每一列是 [錯誤碼, 訊息, 預期狀態碼]
  test.each([
    [LOGIN_ERROR.INVALID_PARAMS, '參數資料類型不正確', 400],
    [LOGIN_ERROR.USER_NOT_FOUND, '會員不存在', 401],
    [LOGIN_ERROR.WRONG_PASSWORD, '密碼錯誤', 401],
    [LOGIN_ERROR.SYSTEM_ERROR, '系統發生錯誤，請稍後再試', 500],
  ])(
    '%s（%s）→ HTTP %i，畫面訊息不變，而且不發任何 token',
    async (code, message, expectedStatus) => {
      login.mockResolvedValue({ status: 'error', code, message })

      const response = await POST(makeRequest())

      expect(response).toMatchObject({
        type: 'error',
        message, // 訊息文字維持原樣（例如「密碼錯誤」）
        status: expectedStatus,
      })
      expect(startLoginSession).not.toHaveBeenCalled() // 失敗時不能發 token
    }
  )

  test('發 token 時丟錯 → 500 與看得懂的訊息，原因寫進伺服器的 console.error', async () => {
    login.mockResolvedValue({ status: 'success', payload: { user: {} } }) // 成功但沒有 user_id
    const failure = new Error('startLoginSession: 缺少 userId') // 模擬 startLoginSession 丟的錯
    startLoginSession.mockRejectedValueOnce(failure) // 只讓這一次呼叫失敗
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {}) // 監看，同時不弄髒測試輸出

    const response = await POST(makeRequest())

    expect(response).toMatchObject({
      type: 'error',
      message: '登入失敗，請稍後再試', // 給使用者看的字，不含內部原因
      status: 500,
    })
    expect(spy).toHaveBeenCalledWith('[login] 發 token 失敗:', failure) // 原因只留在伺服器
    spy.mockRestore() // 把 console.error 還原
  })

  test('service 沒給 code（舊程式或意外）→ 500，不誤報成 401', async () => {
    login.mockResolvedValue({ status: 'error', message: '不明錯誤' })

    const response = await POST(makeRequest())

    expect(response).toMatchObject({ type: 'error', status: 500 })
    expect(startLoginSession).not.toHaveBeenCalled()
  })
})
