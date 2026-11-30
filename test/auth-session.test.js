// ========================================
// 測試：lib/auth-session.js（登入發兩顆 token、換發流程）
// ========================================
// 這裡把 jwt-session、refresh-token、prisma 都換成假的，只檢查 auth-session 自己的邏輯：
// 「該呼叫誰、傳什麼參數、什麼情況不能發新 token」
import { jest } from '@jest/globals'

jest.unstable_mockModule('server-only', () => ({})) // 測試時略過伺服器端限制

// 假的函式：記錄被呼叫的參數，回傳值由每個測試自己決定
const createSession = jest.fn(async () => undefined)
const issueRefreshToken = jest.fn(async () => undefined)
const rotateRefreshToken = jest.fn()
const revokeFamily = jest.fn(async () => undefined)
const findUser = jest.fn()

jest.unstable_mockModule('@/lib/jwt-session', () => ({ createSession }))
jest.unstable_mockModule('@/lib/refresh-token', () => ({
  issueRefreshToken,
  rotateRefreshToken,
  revokeFamily,
}))
jest.unstable_mockModule('@/lib/prisma', () => ({
  default: { user: { findUnique: findUser } },
}))

const {
  startLoginSession,
  refreshLoginSession,
  ACCESS_TOKEN_TTL,
  ACCESS_TOKEN_COOKIE,
} = await import('../lib/auth-session.js')

beforeEach(() => {
  jest.clearAllMocks() // 每個測試前清掉呼叫記錄與預設回傳值
})

const USER_ID = 'user-1'

describe('Access Token 壽命設定', () => {
  test('Access Token 是 15 分鐘（不再是 3 天）', () => {
    expect(ACCESS_TOKEN_TTL).toBe('15m')
    expect(ACCESS_TOKEN_COOKIE).toBe('ACCESS_TOKEN')
  })
})

describe('startLoginSession（登入）', () => {
  test('同時發 15 分鐘的 Access Token 與 Refresh Token', async () => {
    await startLoginSession(USER_ID, 'jest-agent')

    expect(createSession).toHaveBeenCalledWith(
      { userId: USER_ID },
      '15m',
      'ACCESS_TOKEN'
    )
    expect(issueRefreshToken).toHaveBeenCalledWith(USER_ID, {
      userAgent: 'jest-agent',
    })
  })

  test('沒有 userId 就不發任何 token，並丟出錯誤', async () => {
    await expect(startLoginSession(undefined)).rejects.toThrow('缺少 userId')

    expect(createSession).not.toHaveBeenCalled()
    expect(issueRefreshToken).not.toHaveBeenCalled()
  })
})

describe('refreshLoginSession（換發）', () => {
  test('舊 Refresh Token 不能用：原因原樣回傳，不發任何新 token', async () => {
    rotateRefreshToken.mockResolvedValue({ ok: false, reason: 'expired' })

    const result = await refreshLoginSession('old-token', 'ua')

    expect(result).toEqual({ ok: false, reason: 'expired' })
    expect(createSession).not.toHaveBeenCalled()
    expect(issueRefreshToken).not.toHaveBeenCalled()
  })

  test('帳號已被停用：整個家族作廢，不發新 token', async () => {
    rotateRefreshToken.mockResolvedValue({
      ok: true,
      userId: USER_ID,
      familyId: 'fam-1',
    })
    findUser.mockResolvedValue({ valid: false })

    const result = await refreshLoginSession('old-token', 'ua')

    expect(result).toEqual({ ok: false, reason: 'user-disabled' })
    expect(revokeFamily).toHaveBeenCalledWith('fam-1')
    expect(createSession).not.toHaveBeenCalled()
  })

  test('找不到使用者（已被刪除）也視為停用', async () => {
    rotateRefreshToken.mockResolvedValue({
      ok: true,
      userId: USER_ID,
      familyId: 'fam-1',
    })
    findUser.mockResolvedValue(null)

    expect(await refreshLoginSession('old-token')).toEqual({
      ok: false,
      reason: 'user-disabled',
    })
  })

  test('成功：發新的 Access Token，並沿用同一個 familyId 發新的 Refresh Token', async () => {
    rotateRefreshToken.mockResolvedValue({
      ok: true,
      userId: USER_ID,
      familyId: 'fam-1',
    })
    findUser.mockResolvedValue({ valid: true })

    const result = await refreshLoginSession('old-token', 'ua')

    expect(result).toEqual({ ok: true, userId: USER_ID, familyId: 'fam-1' })
    expect(createSession).toHaveBeenCalledWith(
      { userId: USER_ID },
      '15m',
      'ACCESS_TOKEN'
    )
    expect(issueRefreshToken).toHaveBeenCalledWith(USER_ID, {
      familyId: 'fam-1',
      userAgent: 'ua',
    })
  })
})
