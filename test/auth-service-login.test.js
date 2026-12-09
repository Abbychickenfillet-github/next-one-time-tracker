// ========================================
// 測試：services/auth.service.js 的 login()，失敗時的 code 欄位
// ========================================
// 重點：每一種失敗都要帶對的 code，route 才能對應到正確的 HTTP 狀態碼（issue #23）
// 這裡把資料庫（prisma）與密碼比對（bcrypt）換成假的，不連真的資料庫
import { jest } from '@jest/globals'

// config/server.config.js、lib/otp.js 開頭有 import 'server-only'（限制只能在伺服器端載入），
// 在 Jest 裡會直接丟錯，所以換成空模組（其他測試檔也是這樣處理）
jest.unstable_mockModule('server-only', () => ({}))

// ---------- 假的 prisma：只需要 user.findUnique ----------
const findUnique = jest.fn()
jest.unstable_mockModule('../lib/prisma.js', () => ({
  default: { user: { findUnique } },
}))

// ---------- 假的 bcrypt：compare 由各測試決定回 true 或 false ----------
const compare = jest.fn()
jest.unstable_mockModule('bcrypt', () => ({ default: { compare } }))

const { login } = await import('../services/auth.service.js')
const { LOGIN_ERROR } = await import('../lib/login-error.js')

// 符合 loginSchema 的假資料：email 格式正確、密碼 8-30 字元（這是測試用假密碼）
const VALID_INPUT = { email: 'a@example.invalid', password: 'test-password-1' }

beforeEach(() => {
  jest.clearAllMocks()
})

describe('login() 失敗時的 code', () => {
  test('欄位型態不對（email 不是字串）→ INVALID_PARAMS，而且根本不查資料庫', async () => {
    const result = await login({ email: 123, password: 'x' })

    expect(result).toMatchObject({
      status: 'error',
      code: LOGIN_ERROR.INVALID_PARAMS,
    })
    expect(findUnique).not.toHaveBeenCalled()
  })

  test('密碼少於 8 個字元 → INVALID_PARAMS（欄位驗證擋下，不查資料庫）', async () => {
    const result = await login({ email: 'a@example.invalid', password: 'short' })

    expect(result).toMatchObject({
      status: 'error',
      code: LOGIN_ERROR.INVALID_PARAMS,
    })
    expect(findUnique).not.toHaveBeenCalled()
  })

  test('資料庫找不到這個 email → USER_NOT_FOUND，訊息「會員不存在」', async () => {
    findUnique.mockResolvedValue(null) // null 代表不存在

    const result = await login(VALID_INPUT)

    expect(result).toMatchObject({
      status: 'error',
      code: LOGIN_ERROR.USER_NOT_FOUND,
      message: '會員不存在',
    })
  })

  test('密碼比對失敗 → WRONG_PASSWORD，訊息「密碼錯誤」', async () => {
    findUnique.mockResolvedValue({ user_id: 'u1', password: 'hash' })
    compare.mockResolvedValue(false)

    const result = await login(VALID_INPUT)

    expect(result).toMatchObject({
      status: 'error',
      code: LOGIN_ERROR.WRONG_PASSWORD,
      message: '密碼錯誤',
    })
  })

  test('資料庫丟出意外 → SYSTEM_ERROR', async () => {
    findUnique.mockRejectedValue(new Error('db down'))
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {}) // 不要讓錯誤訊息洗版

    const result = await login(VALID_INPUT)

    expect(result).toMatchObject({
      status: 'error',
      code: LOGIN_ERROR.SYSTEM_ERROR,
    })
    spy.mockRestore()
  })

  test('登入成功 → status 是 success，沒有 code，而且不回傳密碼', async () => {
    findUnique.mockResolvedValue({ user_id: 'u1', password: 'hash' })
    compare.mockResolvedValue(true)

    const result = await login(VALID_INPUT)

    expect(result.status).toBe('success')
    expect(result.code).toBeUndefined()
    expect(result.payload.user.password).toBeUndefined()
  })
})
