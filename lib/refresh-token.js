// ========================================
// 🔄 Refresh Token（長效換票憑證）
// ========================================
// 用途：Access Token（15 分鐘）過期後，瀏覽器拿 Refresh Token 來換一組新的，使用者不用重新登入
//
// 和 Access Token 的差別：
// | 項目     | Access Token（ACCESS_TOKEN cookie） | Refresh Token（REFRESH_TOKEN cookie） |
// | 形式     | JWT，用私鑰簽章                     | 32 bytes 隨機字串（不是 JWT）         |
// | 壽命     | 15 分鐘                             | 30 天                                 |
// | 驗證方式 | 驗簽章與 exp，不查資料庫            | 雜湊後查資料庫                        |
// | 能否撤銷 | 不能，等它過期                      | 能，資料庫 revokedAt 填上時間就作廢   |
//
// 安全設計：
// 1. 資料庫只存 SHA-256 雜湊，資料庫外洩時拿不到可用的 token
// 2. 每次換發都會「輪替」：舊的立刻作廢，發一個新的
// 3. 已作廢的 token 又被拿來用（超過寬限時間），代表可能被偷，整組（同一個 familyId）全部作廢
// ========================================

import 'server-only' // 只能在伺服器端使用，避免這個檔案被打包進瀏覽器
import crypto from 'node:crypto' // Node 內建的加密模組：產生隨機字串、做 SHA-256
import { cookies } from 'next/headers' // Next.js 讀寫請求 cookie 的函式（在 Route Handler 裡使用）
import prisma from '@/lib/prisma' // Prisma 資料庫連線

// cookie 的名稱：瀏覽器裡存 Refresh Token 的那一格
export const REFRESH_COOKIE = 'REFRESH_TOKEN'

// Refresh Token 的有效天數
export const REFRESH_TOKEN_DAYS = 30

// 寬限時間（毫秒）：剛被輪替掉的舊 token，在這段時間內又被用到，視為「兩個分頁同時換發」，
// 只回失敗，不要把整組作廢（否則使用者開兩個分頁會偶爾被登出）
export const REUSE_GRACE_MS = 10 * 1000

// Refresh Token cookie 的路徑：只有網址以 /api 開頭的請求才會帶它，頁面導覽不會帶
const REFRESH_COOKIE_PATH = '/api'

/**
 * 把 token 做 SHA-256 雜湊，資料庫只存這個結果
 * @param {string} token 隨機字串明文（瀏覽器 cookie 裡的那串）
 * @returns {string} 64 個字元的十六進位雜湊字串
 */
export const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex') 
  // 建立 sha256 → 放入 token → 輸出 hex 字串

/**
 * 產生一個新的隨機 token（明文）
 * @returns {string} 43 個字元的隨機字串（32 bytes，用 base64url 編碼）
 */
export const generateToken = () => crypto.randomBytes(32).toString('base64url') // 32 bytes 密碼學安全亂數

/**
 * 把 Refresh Token 寫進瀏覽器的 cookie
 * @param {string} token 隨機字串明文
 * @param {Date} expiresAt cookie 到期時間
 */
export async function setRefreshCookie(token, expiresAt) {
  const cookieStore = await cookies() // Next.js 15 的 cookies() 回傳 Promise，要 await
  cookieStore.set(REFRESH_COOKIE, token, {
    httpOnly: true, // 前端 JavaScript 讀不到，防止 XSS 偷走
    secure: process.env.NODE_ENV === 'production', // 正式站（https）才加 secure；本機 http 開發不加
    sameSite: 'strict', // 只有「同一個網站」發出的請求才帶：換發與登出都是自己頁面發的，不需要放寬
    path: REFRESH_COOKIE_PATH, // 只在 /api 底下帶
    expires: expiresAt, // 到期後瀏覽器自動刪掉
  })
}

/**
 * 刪除瀏覽器裡的 Refresh Token cookie
 */
export async function clearRefreshCookie() {
  const cookieStore = await cookies() // 取得 cookie 存取物件
  // 刪 cookie 的做法：用「同樣的名稱與 path」寫一個 maxAge=0 的空值，瀏覽器就會刪掉
  cookieStore.set(REFRESH_COOKIE, '', { path: REFRESH_COOKIE_PATH, maxAge: 0 })
}

/**
 * 發行一顆新的 Refresh Token：產生隨機字串 → 雜湊後存資料庫 → 明文寫進 cookie
 * @param {string} userId 使用者 ID（User.user_id）
 * @param {object} [options] 選項
 * @param {string} [options.familyId] 同一次登入的整串 token 共用的編號；登入時不給（會新產生），換發時沿用舊的
 * @param {string|null} [options.userAgent] 登入時的瀏覽器資訊（選填，存起來之後可做裝置清單）
 *
 * 參數寫法 (userId, { familyId, userAgent } = {}) 怎麼讀：
 *   只有兩個參數：userId，和一個「選項物件」
 *   { familyId, userAgent }：解構，把物件裡的兩個屬性直接拆成兩個變數
 *   = {}：沒傳第二個參數時拿空物件來拆；少了它，只傳 userId 會丟 TypeError
 *   用物件的原因：靠名字對應、不靠位置。登入傳 { userAgent }；換發傳 { familyId, userAgent }
 *   大括號不能省：直接傳 userAgent 字串，兩個變數都會是 undefined，而且不會報錯
 */
export async function issueRefreshToken(userId, { familyId, userAgent } = {}) {
  // token 是變數名稱；generateToken() 是呼叫上面的函式，回傳值（43 字元亂數字串）放進 token
  const token = generateToken() // 明文 token，只會出現在這一刻與使用者的 cookie
  // 到期時間 = 現在 + 30 天（天數 × 24 小時 × 60 分 × 60 秒 × 1000 毫秒）
  // Date.now()：回傳一個數字（時間戳），是從 1970-01-01 00:00:00 UTC（台灣時間早上 8 點）到現在的毫秒數
  // 它的單位是毫秒，天數也要換成毫秒才能相加：30 天 = 2,592,000,000 毫秒
  // new Date(毫秒數)：把加總結果變回日期物件，才能存進資料庫的 DateTime 欄位
  const expiresAt = new Date(
    Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000
  )

  // prisma.refreshToken：對應 prisma/schema.prisma 的 model RefreshToken
  // create 收一個物件，要寫入的欄位放在 data 這個 key 裡（Prisma 規定的名稱，跟別處的變數 data 無關）
  // 跟 data 同一層還可以放 select、include、omit，控制「寫完要回傳什麼」
  // id、createdAt 不用寫（schema 有 @default）；revokedAt 不寫就是空值，代表還沒作廢
  await prisma.refreshToken.create({
    data: {
      userId, // 這顆 token 屬於誰
      tokenHash: hashToken(token), // 只存雜湊，不存明文
      familyId: familyId ?? crypto.randomUUID(), // 沒給就開一個新的家族
      expiresAt, // 資料庫這邊也記到期時間，不能只靠 cookie
      userAgent: userAgent ?? null, // 沒有就存 null
    },
  })

  await setRefreshCookie(token, expiresAt) // 明文寫進 httpOnly cookie
}

/**
 * 拿 cookie 裡的 Refresh Token 來「換」：檢查有效性並作廢舊的（輪替的前半段）
 * 這個函式只管資料庫判斷；發新的 token 由呼叫者接著做
 * @param {string|undefined} token 瀏覽器 cookie 裡的隨機字串明文
 * @returns {Promise<{ok: true, userId: string, familyId: string} | {ok: false, reason: string}>}
 *   ok=true：可以換發，回傳這顆 token 的使用者與家族
 *   ok=false：不能換發，reason 是原因：
 *     'missing' 沒有 token；'invalid' 資料庫查不到；'expired' 已過期；
 *     'recently-rotated' 剛被換掉（可能是兩個分頁同時換發）；'reused' 已作廢又被使用（整組已作廢）
 */
export async function rotateRefreshToken(token) {
  // 1. cookie 裡根本沒有 token
  if (!token) return { ok: false, reason: 'missing' }

  // 2. 用雜湊去資料庫查這顆 token
  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(token) },
  })
  if (!row) return { ok: false, reason: 'invalid' } // 查不到：偽造的或早就被清掉

  const now = new Date() // 現在時間，下面比較都用同一個時間點

  // 3. 已經過期
  if (row.expiresAt <= now) return { ok: false, reason: 'expired' }

  // 4. 已經作廢（被輪替過、或登出過）卻又被拿來用
  if (row.revokedAt) {
    // 作廢才幾秒內：很可能是兩個分頁同時換發，只回失敗，不整組作廢
    if (now.getTime() - row.revokedAt.getTime() <= REUSE_GRACE_MS) {
      return { ok: false, reason: 'recently-rotated' }
    }
    // 作廢很久之後又出現：可能被偷，把這個家族還沒作廢的 token 全部作廢（兩邊都被登出）
    await revokeFamily(row.familyId)
    return { ok: false, reason: 'reused' }
  }

  // 5. 一切正常：把這顆標記為作廢（輪替）。
  // 用 updateMany + 條件 revokedAt: null 做「原子操作」：
  // 兩個請求同時進來，只有一個的 count 會是 1，另一個是 0
  const { count } = await prisma.refreshToken.updateMany({
    where: { id: row.id, revokedAt: null }, // 只改「還沒作廢」的這一筆
    data: { revokedAt: now }, // 填上作廢時間
  })
  if (count !== 1) return { ok: false, reason: 'recently-rotated' } // 被另一個請求搶先換掉了

  return { ok: true, userId: row.userId, familyId: row.familyId }
}

/**
 * 把一個家族裡所有還沒作廢的 token 全部作廢
 * @param {string} familyId 家族編號
 */
export async function revokeFamily(familyId) {
  await prisma.refreshToken.updateMany({
    where: { familyId, revokedAt: null }, // 同一家族、還沒作廢的
    data: { revokedAt: new Date() }, // 全部填上作廢時間
  })
}

/**
 * 登出時使用：作廢目前這顆 Refresh Token，並刪掉瀏覽器的 cookie
 * 就算 cookie 裡沒有 token 也不會出錯（使用者可能已經登出過）
 */
export async function revokeRefreshToken() {
  const cookieStore = await cookies() // 取得 cookie 存取物件
  const token = cookieStore.get(REFRESH_COOKIE)?.value // 讀出 Refresh Token 明文（沒有就是 undefined）

  if (token) {
    // 資料庫裡把這顆還沒作廢的標記為作廢；已經作廢的不動（保留當初的作廢時間）
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(token), revokedAt: null },
      data: { revokedAt: new Date() },
    })
  }

  await clearRefreshCookie() // 不論有沒有 token，都把瀏覽器的 cookie 刪掉
}
