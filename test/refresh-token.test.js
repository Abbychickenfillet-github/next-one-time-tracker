// ========================================
// 測試：lib/refresh-token.js（Refresh Token 的發行、輪替、重用偵測、撤銷）
// ========================================
// 做法：用「記憶體版的假資料庫」取代 Prisma，不連真的資料庫；
// 用假的 cookie 儲存取代 next/headers，檢查寫入的 cookie 設定。
import { jest } from '@jest/globals'

// 這個檔案只能在伺服器端使用，測試時略過檢查
jest.unstable_mockModule('server-only', () => ({}))

// ---------- 假的 cookie 儲存（取代 next/headers 的 cookies()） ----------
const cookieStore = { get: jest.fn(), set: jest.fn() }
jest.unstable_mockModule('next/headers', () => ({
  cookies: jest.fn(async () => cookieStore),
}))

// ---------- 假的 Prisma（只實作 refreshToken 會用到的三個方法） ----------
let rows = [] // 假資料表：每一列是一筆 RefreshToken

/**
 * 判斷一列資料是否符合 where 條件（只支援這支程式用到的欄位）
 * @param {object} row 資料列
 * @param {object} where 條件，例如 { familyId, revokedAt: null }
 * @returns {boolean} 是否符合
 */
const matches = (row, where) =>
  Object.entries(where).every(([key, value]) => row[key] === value)

const prismaMock = {
  refreshToken: {
    // 新增一筆：補上 id 與 revokedAt 預設值
    create: jest.fn(async ({ data }) => {
      const row = { id: `id-${rows.length + 1}`, revokedAt: null, ...data }
      rows.push(row)
      return row
    }),
    // 用 tokenHash 找一筆（沒有就回 null）
    findUnique: jest.fn(
      async ({ where }) => rows.find((r) => matches(r, where)) ?? null
    ),
    // 批次更新：回傳被更新的筆數 { count }
    updateMany: jest.fn(async ({ where, data }) => {
      const targets = rows.filter((r) => matches(r, where))
      targets.forEach((r) => Object.assign(r, data))
      return { count: targets.length }
    }),
  },
}
jest.unstable_mockModule('@/lib/prisma', () => ({ default: prismaMock }))

// 要測試的模組（必須在上面的 mock 都設定好之後才 import）
const {
  hashToken,
  generateToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  REFRESH_COOKIE,
  REUSE_GRACE_MS,
} = await import('../lib/refresh-token.js')

beforeEach(() => {
  rows = [] // 每個測試都從空資料表開始
  jest.clearAllMocks() // 清掉呼叫記錄
})

const USER_ID = '11111111-1111-4111-8111-111111111111' // 測試用的使用者 ID

// 發一顆 token 並回傳明文：從 cookie 的 set 呼叫裡取出剛寫進 cookie 的那串
const issueAndGetToken = async (options) => {
  await issueRefreshToken(USER_ID, options)
  const [, token] = cookieStore.set.mock.calls.at(-1) // set(name, value, options) 的第二個參數
  return token
}

describe('hashToken / generateToken', () => {
  test('相同輸入得到相同雜湊，長度是 64 個十六進位字元（SHA-256）', () => {
    expect(hashToken('abc')).toBe(hashToken('abc'))
    expect(hashToken('abc')).toMatch(/^[0-9a-f]{64}$/)
    expect(hashToken('abc')).not.toBe(hashToken('abd'))
  })

  test('產生的 token 是 43 個字元的 base64url，而且每次都不同', () => {
    const a = generateToken()
    const b = generateToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/) // 32 bytes → base64url 43 字元
    expect(a).not.toBe(b)
  })
})

describe('issueRefreshToken', () => {
  test('資料庫只存雜湊（不存明文），cookie 存明文', async () => {
    const token = await issueAndGetToken({ userAgent: 'jest' })

    expect(rows).toHaveLength(1)
    expect(rows[0].tokenHash).toBe(hashToken(token)) // 資料庫是雜湊
    expect(JSON.stringify(rows[0])).not.toContain(token) // 整列資料找不到明文
    expect(rows[0]).toMatchObject({
      userId: USER_ID,
      userAgent: 'jest',
      revokedAt: null,
    })
  })

  test('cookie 設定：httpOnly、sameSite=strict、path=/api、到期約 30 天後', async () => {
    await issueRefreshToken(USER_ID)

    const [name, , options] = cookieStore.set.mock.calls[0]
    expect(name).toBe(REFRESH_COOKIE)
    expect(options).toMatchObject({
      httpOnly: true,
      sameSite: 'strict',
      path: '/api',
    })

    const days =
      (options.expires.getTime() - Date.now()) / (24 * 60 * 60 * 1000)
    expect(days).toBeGreaterThan(29.99)
    expect(days).toBeLessThanOrEqual(30)
  })

  test('登入時開新家族；換發時沿用傳入的 familyId', async () => {
    await issueRefreshToken(USER_ID)
    await issueRefreshToken(USER_ID)
    expect(rows[0].familyId).toBeString()
    expect(rows[0].familyId).not.toBe(rows[1].familyId) // 兩次登入是兩個家族

    await issueRefreshToken(USER_ID, { familyId: 'fam-1' })
    expect(rows[2].familyId).toBe('fam-1')
  })
})

describe('rotateRefreshToken', () => {
  test('沒有 token → missing；資料庫查不到 → invalid', async () => {
    expect(await rotateRefreshToken(undefined)).toEqual({
      ok: false,
      reason: 'missing',
    })
    expect(await rotateRefreshToken('不存在的字串')).toEqual({
      ok: false,
      reason: 'invalid',
    })
  })

  test('已過期 → expired', async () => {
    const token = await issueAndGetToken()
    rows[0].expiresAt = new Date(Date.now() - 1000) // 把到期時間改成 1 秒前
    expect(await rotateRefreshToken(token)).toEqual({
      ok: false,
      reason: 'expired',
    })
  })

  test('正常換發：回傳使用者與家族，並把舊的標記為作廢', async () => {
    const token = await issueAndGetToken()

    const result = await rotateRefreshToken(token)

    expect(result).toEqual({
      ok: true,
      userId: USER_ID,
      familyId: rows[0].familyId,
    })
    expect(rows[0].revokedAt).toBeInstanceOf(Date) // 舊的已作廢
  })

  test('作廢後幾秒內又被使用（兩個分頁同時換發）→ recently-rotated，不整組作廢', async () => {
    const token = await issueAndGetToken()
    await rotateRefreshToken(token) // 第一次：成功
    // 同一家族再發一顆新的（模擬換發後發的新 token）
    await issueRefreshToken(USER_ID, { familyId: rows[0].familyId })

    const second = await rotateRefreshToken(token) // 第二次拿舊 token

    expect(second).toEqual({ ok: false, reason: 'recently-rotated' })
    expect(rows[1].revokedAt).toBeNull() // 新發的那顆沒有被連帶作廢
  })

  test('作廢很久之後又被使用（疑似被偷）→ reused，整個家族全部作廢', async () => {
    const token = await issueAndGetToken()
    await rotateRefreshToken(token)
    await issueRefreshToken(USER_ID, { familyId: rows[0].familyId }) // 新的一顆（合法使用者手上那顆）
    rows[0].revokedAt = new Date(Date.now() - REUSE_GRACE_MS - 5000) // 把作廢時間改到寬限期之前

    const replay = await rotateRefreshToken(token) // 攻擊者拿舊 token 來換

    expect(replay).toEqual({ ok: false, reason: 'reused' })
    expect(rows[1].revokedAt).toBeInstanceOf(Date) // 合法使用者那顆也被作廢（兩邊都被登出）
  })

  test('兩個請求同時換發：updateMany 只更新到 0 筆的那個 → recently-rotated', async () => {
    const token = await issueAndGetToken()
    // 模擬「查詢後、更新前」被別的請求搶先作廢：讓第一次 updateMany 回報 0 筆
    prismaMock.refreshToken.updateMany.mockImplementationOnce(async () => ({
      count: 0,
    }))

    expect(await rotateRefreshToken(token)).toEqual({
      ok: false,
      reason: 'recently-rotated',
    })
  })
})

describe('revokeRefreshToken（登出）', () => {
  test('有 token：資料庫標記作廢，並刪除瀏覽器 cookie', async () => {
    const token = await issueAndGetToken()
    cookieStore.get.mockReturnValue({ value: token }) // 瀏覽器帶來的 cookie
    cookieStore.set.mockClear()

    await revokeRefreshToken()

    expect(rows[0].revokedAt).toBeInstanceOf(Date)
    expect(cookieStore.set).toHaveBeenCalledWith(REFRESH_COOKIE, '', {
      path: '/api',
      maxAge: 0,
    })
  })

  test('沒有 token：不查資料庫，只刪 cookie，不會出錯', async () => {
    cookieStore.get.mockReturnValue(undefined)

    await expect(revokeRefreshToken()).resolves.toBeUndefined()

    expect(prismaMock.refreshToken.updateMany).not.toHaveBeenCalled()
    expect(cookieStore.set).toHaveBeenCalledWith(REFRESH_COOKIE, '', {
      path: '/api',
      maxAge: 0,
    })
  })
})
