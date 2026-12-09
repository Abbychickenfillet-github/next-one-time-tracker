// ========================================
// 測試：services/auth.service.js 的 resetPassword()
// ========================================
// 重點：User 資料表的主鍵是 user_id（沒有 id），更新密碼的 where 要用它，否則重設密碼一定失敗
// 這裡把資料庫（prisma）與密碼雜湊（bcrypt）換成假的，不連真的資料庫
import { jest } from '@jest/globals' // ESM 模式下要自己 import jest

// config/server.config.js、lib/otp.js 開頭有 import 'server-only'，在 Jest 裡會丟錯，換成空模組
jest.unstable_mockModule('server-only', () => ({}))

// ---------- 假的 prisma ----------
const findFirst = jest.fn() // 對應 prisma.otp.findFirst：查驗證碼
const deleteMany = jest.fn() // 對應 prisma.otp.deleteMany：用過的驗證碼要刪掉
const findUnique = jest.fn() // 對應 prisma.user.findUnique：查會員
// 對應 prisma.user.update：模仿真的 Prisma，where 沒有唯一欄位就丟錯
const update = jest.fn(async ({ where, data }) => {
  if (!where.user_id) throw new Error('where needs user_id') // User 的主鍵是 user_id
  return { user_id: where.user_id, name: null, password: data.password } // 回傳更新後的那筆資料
})
// 把上面的假函式組成跟 lib/prisma.js 一樣形狀的物件
jest.unstable_mockModule('../lib/prisma.js', () => ({
  default: { otp: { findFirst, deleteMany }, user: { findUnique, update } },
}))

// ---------- 假的 bcrypt ----------
const hash = jest.fn() // 對應 bcrypt.hash：產生密碼雜湊
jest.unstable_mockModule('bcrypt', () => ({ default: { hash } })) // 換掉真的 bcrypt

// mock 設定好之後才能 import 要測的檔案
const { resetPassword } = await import('../services/auth.service.js')

// 符合 resetPasswordSchema 的假資料（測試用假密碼；token 是 6 個字元）
const VALID_INPUT = {
  email: 'a@example.invalid', // 假信箱
  password: 'test-password-1', // 假的新密碼
  token: '123456', // 假的驗證碼
}

// 每個測試開始前清掉上一個測試留下的呼叫紀錄
beforeEach(() => {
  jest.clearAllMocks() // 只清紀錄，上面寫的假行為還在
})

describe('resetPassword()', () => {
  test('驗證碼正確 → 更新這位會員的密碼，回傳 success 而且不含密碼', async () => {
    findFirst.mockResolvedValue({ id: 'otp1' }) // 查得到未過期的驗證碼
    findUnique.mockResolvedValue({ user_id: 'u1', password: 'old-hash' }) // 查得到會員
    hash.mockResolvedValue('new-hash') // 假的雜湊結果

    const result = await resetPassword(VALID_INPUT) // 執行要測的函式

    expect(result.status).toBe('success') // 重設要成功
    expect(result.payload.user).toEqual({ user_id: 'u1', name: '' }) // 沒有 password，null 轉成空字串
  })
})
