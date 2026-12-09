// ========================================
// 🔐 登入／換發 session 的共用流程
// ========================================
// 登入有三個入口（本地帳密、Google、LINE），換發有一個入口（/api/auth/refresh），
// 它們做的事相同：發 Access Token（短效 JWT）+ 發 Refresh Token（長效隨機字串）。
// 集中寫在這裡，數字（壽命、cookie 名稱）只改一處。
// ========================================

import 'server-only' // 只能在伺服器端使用
import prisma from '@/lib/prisma' // 換發時要確認帳號沒被停用
import { createSession } from '@/lib/jwt-session' // 簽發 JWT 並寫進 ACCESS_TOKEN cookie
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeFamily,
} from '@/lib/refresh-token' // Refresh Token 的發行、輪替、整組作廢

// 為什麼用常數，不在呼叫的地方直接寫值：
// 1. 一個值只寫一次：登入（startLoginSession）和換發（refreshLoginSession）共用，改一處兩邊一起變
// 2. 名稱就是說明：ACCESS_TOKEN_TTL 比裸字串 '15m' 看得出用途（TTL＝time to live，存活時間）
// 3. 打錯常數名稱會報錯；打錯字串（例如 'ACCES_TOKEN'）不會報錯，只會默默寫出另一個 cookie

// Access Token 放在瀏覽器的哪個 cookie
// ACCESS_TOKEN_COOKIE 是變數名稱，'ACCESS_TOKEN' 是它裝的字串；傳這個變數就是傳 'ACCESS_TOKEN'
// 注意：很多 API 讀 cookie 時仍直接寫字串 'ACCESS_TOKEN'，要改名得連那些地方一起改
export const ACCESS_TOKEN_COOKIE = 'ACCESS_TOKEN'

// Access Token 的壽命：15 分鐘（時間單位：d 天、h 小時、m 分鐘、s 秒）
// 越短，被偷後能用的時間越短；過期後前端會自動用 Refresh Token 換新的
export const ACCESS_TOKEN_TTL = '15m'

/**
 * 登入成功後呼叫：同時發 Access Token 與 Refresh Token
 * @param {string} userId 登入的使用者 ID（User.user_id）
 * @param {string|null} [userAgent] 瀏覽器資訊，來自請求標頭 user-agent（選填）
 * @throws {Error} userId 是空值時丟出錯誤，避免發出「不屬於任何人」的 token
 */
export async function startLoginSession(userId, userAgent) {
  // 沒有 userId 代表上游登入流程出問題，不能發 token
  // throw 不會跳 Swal：錯誤往上丟給呼叫它的 route.js
  //   本地登入的 route.js 用 try/catch 接住，console.error 印在伺服器終端機，回 500 和一句訊息
  //   Google、LINE 登入的 route 目前沒有接，Next.js 會回沒有內容的 500，錯誤一樣印在伺服器終端機
  if (!userId) throw new Error('startLoginSession: 缺少 userId')

  // 1. 簽發 15 分鐘的 Access Token，寫進 ACCESS_TOKEN cookie
  //    三個參數：payload、有效期限（'15m'，蓋掉 createSession 的預設 '7d'）、cookie 名稱
  await createSession({ userId }, ACCESS_TOKEN_TTL, ACCESS_TOKEN_COOKIE)
  // 2. 發 30 天的 Refresh Token（資料庫存雜湊，cookie 存明文）
  //    第二個參數是物件：{ userAgent } 是 { userAgent: userAgent } 的簡寫；登入時不給 familyId
  await issueRefreshToken(userId, { userAgent })
}

/**
 * 換發：用 Refresh Token 換一組新的 Access Token + Refresh Token（輪替）
 * @param {string|undefined} refreshToken 瀏覽器 REFRESH_TOKEN cookie 裡的明文
 * @param {string|null} [userAgent] 瀏覽器資訊（選填）
 * @returns {Promise<{ok: true, userId: string, familyId: string} | {ok: false, reason: string}>}
 *   ok=false 的 reason 除了 rotateRefreshToken 的原因，還多一個 'user-disabled'（帳號已被停用）
 */
export async function refreshLoginSession(refreshToken, userAgent) {
  // 1. 檢查並作廢舊的 Refresh Token
  const result = await rotateRefreshToken(refreshToken)
  if (!result.ok) return result // 不能換發，原因原樣往上回

  // 2. 確認帳號還有效；被停用的帳號不再換發，並把這個家族全部作廢
  const user = await prisma.user.findUnique({
    where: { user_id: result.userId }, // User 的主鍵欄位名稱是 user_id
    select: { valid: true }, // 只需要 valid 一個欄位
  })
  if (!user?.valid) {
    await revokeFamily(result.familyId)
    return { ok: false, reason: 'user-disabled' }
  }

  // 3. 發新的 Access Token（15 分鐘）
  await createSession(
    { userId: result.userId },
    ACCESS_TOKEN_TTL,
    ACCESS_TOKEN_COOKIE
  )
  // 4. 發新的 Refresh Token，沿用同一個 familyId，這樣盜用偵測才能追到整串
  await issueRefreshToken(result.userId, {
    familyId: result.familyId,
    userAgent,
  })

  return result
}
