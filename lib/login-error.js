// ========================================
// 登入失敗的「錯誤碼」與「HTTP 狀態碼」對照（只給後端使用）
// ========================================
// 為什麼拆成兩層：
// - service 層（services/auth.service.js）只知道「發生了什麼事」，不應該知道 HTTP
// - route 層（app/(api)/api/auth/local/login/route.js）才決定「回哪個狀態碼」
//
// 為什麼中間要多一個 code，而不是比對中文訊息、或直接傳 HTTP 數字：
// - 做法 A：route 比對訊息  if (data.message === '密碼錯誤') 回 401
//   問題：哪天訊息改成「密碼不正確」，比對不到，狀態碼就跑掉，而且程式不會報錯
// - 做法 B：service 直接回 { httpStatus: 401 }
//   問題：service 綁死 HTTP；而且「會員不存在」和「密碼錯誤」都是 401，光看數字分不出是哪一種
// - 現在的做法：service 回 code: 'WRONG_PASSWORD'，route 查下面的表換成 401
//   message 是給人看的，可以隨時改字；code 是給程式看的，固定不動
//
// 狀態碼定義：RFC 9110（HTTP Semantics，Internet Standard，2022-06）
// - 400 Bad Request：§15.5.1，請求格式有問題（欄位型態不對）
// - 401 Unauthorized：§15.5.2，沒有有效的驗證憑證（帳號或密碼不對）
// - 500 Internal Server Error：§15.6.1，伺服器發生意外
//
// 開放問題（issue #23）：RFC 9110 §15.5.2 寫伺服器回 401 時 MUST 附上 WWW-Authenticate 標頭。
// 這支是 JSON 表單登入，沒有對應的 HTTP 驗證方案可以填，目前不送，尚未決定。
//
// 已決定（2026-12-07）：失敗訊息維持兩句「會員不存在」「密碼錯誤」，不合併成一句。
// 已知取捨：兩者狀態碼同為 401，但從訊息文字仍看得出某個 email 有沒有註冊（帳號列舉）；
// OWASP Authentication Cheat Sheet 建議回通用訊息，本專案目前不採用。

// 【自己寫的】全部 HTTP 狀態碼的常數表（同資料夾的 http-status.js）
import { HTTP_STATUS } from './http-status.js'

/**
 * 登入失敗的原因代碼，service 回傳物件的 code 欄位用它
 * Object.freeze：凍結物件，之後不能被改
 */
export const LOGIN_ERROR = Object.freeze({
  // 傳進來的欄位型態不對（例如 email 不是字串）
  INVALID_PARAMS: 'INVALID_PARAMS',
  // 資料庫找不到這個 email
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  // 找到會員，但 bcrypt 比對密碼失敗
  WRONG_PASSWORD: 'WRONG_PASSWORD',
  // 資料庫連不上或其他意外，不是使用者的錯
  SYSTEM_ERROR: 'SYSTEM_ERROR',
})

/**
 * 錯誤碼 → HTTP 狀態碼
 * [LOGIN_ERROR.XXX]：計算屬性名稱，用變數的「值」當 key
 * 「會員不存在」也回 401 而不是 404：404 代表「網址不存在」，但登入網址本身是存在的
 * 之後多一種失敗原因：上面 LOGIN_ERROR 加一個代碼，這裡加一行對到 HTTP_STATUS
 */
export const LOGIN_ERROR_STATUS = Object.freeze({
  [LOGIN_ERROR.INVALID_PARAMS]: HTTP_STATUS.BAD_REQUEST, // 400
  [LOGIN_ERROR.USER_NOT_FOUND]: HTTP_STATUS.UNAUTHORIZED, // 401
  [LOGIN_ERROR.WRONG_PASSWORD]: HTTP_STATUS.UNAUTHORIZED, // 401
  [LOGIN_ERROR.SYSTEM_ERROR]: HTTP_STATUS.INTERNAL_SERVER_ERROR, // 500
})

/**
 * 依錯誤碼取得 HTTP 狀態碼
 * @param {string|undefined} code service 回傳的 code（LOGIN_ERROR 的其中一個值）
 * @returns {number} HTTP 狀態碼；沒有 code 或不認得時回 500（寧可當系統錯誤，也不要誤報成「密碼錯誤」）
 */
export const getLoginErrorStatus = (code) => {
  // ??：左邊是 null 或 undefined 才用右邊的 500
  return LOGIN_ERROR_STATUS[code] ?? HTTP_STATUS.INTERNAL_SERVER_ERROR
}
