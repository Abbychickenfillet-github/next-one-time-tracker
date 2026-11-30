// ========================================
// 🔄 換發 API：POST /api/auth/refresh
// ========================================
// 用途：Access Token（15 分鐘）過期後，前端自動呼叫這支，用 Refresh Token 換一組新的
// 流程：
// 1. 從 REFRESH_TOKEN cookie 讀出明文
// 2. refreshLoginSession 檢查、作廢舊的、發新的 Access Token 與 Refresh Token
// 3. 成功回 200；
//    失敗回 401：前端就當作「需要重新登入」；
//    例外回 409：代表「另一個分頁剛剛換發完了」，新的 cookie 已經在瀏覽器裡，前端直接重打原本的請求就好
//
// 為什麼用 POST + sameSite=strict：
// 換發會改變伺服器狀態（作廢舊 token），不能用 GET；
// cookie 是 strict，別的網站發來的請求不會帶，所以不需要另外的 CSRF token。
//
// 注意：這支用到 Prisma，要跑在 Node runtime，不要搬到 Edge middleware。
//
// 這支 API 會回的 HTTP 狀態碼：
// | 狀態碼                    | 意思                                                              |
// | 200 OK                    | 成功，新的 ACCESS_TOKEN 與 REFRESH_TOKEN 已經寫進 cookie          |
// | 401 Unauthorized（未授權）| 沒有、無效、過期或已被使用過的 Refresh Token，或帳號被停用，要重新登入 |
// | 409 Conflict（衝突）      | 這顆 Refresh Token 剛被另一個請求換掉了（常見於兩個分頁同時換發），前端重送原請求即可 |
// | 500 Internal Server Error | 伺服器發生意外錯誤，例如資料庫連不上                              |
// ========================================

import { NextResponse as res } from 'next/server' // Next.js 的回應物件
import { cookies } from 'next/headers' // 讀取請求帶來的 cookie
import { successResponse, errorResponse } from '@/lib/utils.js' // 統一的回應格式
import { refreshLoginSession } from '@/lib/auth-session' // 換發主流程
import { REFRESH_COOKIE, clearRefreshCookie } from '@/lib/refresh-token' // cookie 名稱與刪除函式

// 這些原因代表「手上的 Refresh Token 已經沒用了」，順便把瀏覽器的 cookie 刪掉
// 不包含 'missing'（本來就沒有）與 'recently-rotated'
// （另一個分頁剛換發完，新的 cookie 已經在路上，這裡刪掉會把新的也刪掉）
const CLEAR_COOKIE_REASONS = ['invalid', 'expired', 'reused', 'user-disabled']

// 失敗原因對應的訊息（給前端 console 看，不含任何 token）
const MESSAGES = {
  missing: '沒有 Refresh Token，請重新登入',
  invalid: 'Refresh Token 無效，請重新登入',
  expired: 'Refresh Token 已過期，請重新登入',
  reused:
    'Refresh Token 已被使用過，為了安全已登出所有裝置的這次登入，請重新登入',
  'recently-rotated': 'Refresh Token 剛被更新過，請重試',
  'user-disabled': '帳號已被停用',
}

/**
 * 換發 Access Token 與 Refresh Token
 * @param {Request} request 瀏覽器送來的請求（這裡只用到 user-agent 標頭）
 */
export async function POST(request) {
  try {
    // 從 cookie 讀出 Refresh Token 明文（沒有就是 undefined）
    const token = (await cookies()).get(REFRESH_COOKIE)?.value

    // 換發主流程：回傳 { ok: true, ... } 或 { ok: false, reason }
    const result = await refreshLoginSession(
      token,
      request.headers.get('user-agent')
    )

    // 成功：新的 cookie 已經由 createSession、issueRefreshToken 寫進回應
    if (result.ok) {
      return successResponse(res, { message: '換發成功' })
    }

    // 失敗：必要時清掉沒用的 cookie
    if (CLEAR_COOKIE_REASONS.includes(result.reason)) {
      await clearRefreshCookie()
    }
    // 「剛被換掉」回 409（前端重打即可）；其他原因回 401（前端要導向登入）
    const status = result.reason === 'recently-rotated' ? 409 : 401
    return errorResponse(
      res,
      { message: MESSAGES[result.reason] ?? '無法換發，請重新登入' },
      status
    )
  } catch (error) {
    // 只記錯誤名稱，不記錯誤內容，避免不小心把 token 寫進日誌
    console.error('換發 Refresh Token 時發生錯誤:', error?.name)
    return errorResponse(res, { message: '換發過程發生錯誤' }, 500)
  }
}
