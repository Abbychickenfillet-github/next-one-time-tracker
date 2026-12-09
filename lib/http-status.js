// ========================================
// HTTP 狀態碼常數表：用名稱拿數字
// ========================================
// 用法：import { HTTP_STATUS } from '@/lib/http-status'
//       return NextResponse.json(data, { status: HTTP_STATUS.TOO_MANY_REQUESTS })
//
// 清單：IANA HTTP Status Code Registry（Last Updated 2025-09-15）已指派的 64 個碼
//   https://www.iana.org/assignments/http-status-codes/http-status-codes.xhtml
// 中文說明依 MDN「HTTP response status codes」翻譯（查證 2026-12-08）
// 沒列出的數字（例如 105-199、209-225）是尚未指派
// [本專案]＝登入 API 自己決定回的；[自動]＝本機實測由 Node 或 Next.js 回的，不用自己寫

/**
 * 狀態碼名稱 → 數字
 * Object.freeze：凍結物件，之後不能被改
 */
export const HTTP_STATUS = Object.freeze({
  // ---- 1xx 資訊：interim（暫時的）回應，後面還會有一個最終回應 ----
  CONTINUE: 100, // 請繼續送請求內容 [自動：請求帶 Expect: 100-continue 時]
  SWITCHING_PROTOCOLS: 101, // 回應 Upgrade 標頭，改用另一種協定 [自動：npm run dev 熱更新的 WebSocket]
  PROCESSING: 102, // WebDAV 的舊代碼：收到了但還沒有結果；已棄用
  EARLY_HINTS: 103, // 先送 Link 標頭，讓瀏覽器提早預載資源
  UPLOAD_RESUMPTION_SUPPORTED: 104, // IANA 的暫時登記（續傳上傳草案），標示 2026-11-13 到期

  // ---- 2xx 成功 ----
  OK: 200, // 成功 [本專案：登入成功]
  CREATED: 201, // 成功並建立了新資源（常見於 POST）
  ACCEPTED: 202, // 已收下，還沒處理完，也不保證會成功
  // 203（RFC 9110 §15.3.4）：轉換代理改過回應內容時用，讓收件人知道這份被改過
  NON_AUTHORITATIVE_INFORMATION: 203, // 成功，但內容被中間的代理改過，跟原始伺服器的 200 回應不同
  NO_CONTENT: 204, // 成功，沒有內容要回
  RESET_CONTENT: 205, // 請送出請求的文件重設
  PARTIAL_CONTENT: 206, // 只回客戶端要求的那一段（Range 請求）
  MULTI_STATUS: 207, // WebDAV：一個回應帶多個資源各自的狀態
  ALREADY_REPORTED: 208, // WebDAV：同一批成員前面列過了，不重複列
  IM_USED: 226, // 回的是套用差量運算後的結果

  // ---- 3xx 重新導向 ----
  MULTIPLE_CHOICES: 300, // 有多個版本可以選
  MOVED_PERMANENTLY: 301, // 永久搬到新網址
  FOUND: 302, // 暫時改到別的網址
  SEE_OTHER: 303, // 請用 GET 到另一個網址拿結果
  NOT_MODIFIED: 304, // 內容沒變，繼續用快取
  USE_PROXY: 305, // 舊規格的改走代理，因安全問題已棄用
  UNUSED_306: 306, // 不再使用，保留中（不要回這個碼）
  TEMPORARY_REDIRECT: 307, // 暫時改到別的網址，要用同一個方法
  PERMANENT_REDIRECT: 308, // 永久改到新網址，要用同一個方法

  // ---- 4xx 請求端的問題 ----
  BAD_REQUEST: 400, // 請求有問題，伺服器不處理 [本專案：欄位型態不對]
  UNAUTHORIZED: 401, // 沒有通過身分驗證 [本專案：會員不存在、密碼錯誤]
  PAYMENT_REQUIRED: 402, // 原本想用於數位支付，很少使用
  FORBIDDEN: 403, // 沒有存取權限，伺服器拒絕
  NOT_FOUND: 404, // 找不到要求的資源
  METHOD_NOT_ALLOWED: 405, // 認得這個方法但此網址不支援 [自動：用 GET 打只寫了 POST 的登入 API]
  NOT_ACCEPTABLE: 406, // 沒有符合客戶端要求格式的內容
  PROXY_AUTHENTICATION_REQUIRED: 407, // 要先向代理伺服器驗證
  REQUEST_TIMEOUT: 408, // 連線閒置太久，伺服器想關閉
  CONFLICT: 409, // 請求跟伺服器目前的狀態衝突
  GONE: 410, // 內容已永久刪除
  LENGTH_REQUIRED: 411, // 缺少 Content-Length 標頭
  PRECONDITION_FAILED: 412, // 條件式請求的前提不成立
  CONTENT_TOO_LARGE: 413, // 請求內容超過伺服器上限
  URI_TOO_LONG: 414, // 網址太長
  UNSUPPORTED_MEDIA_TYPE: 415, // 不支援這種資料格式
  RANGE_NOT_SATISFIABLE: 416, // Range 要的範圍給不出來
  EXPECTATION_FAILED: 417, // 做不到 Expect 標頭的要求
  UNUSED_418: 418, // IANA 標示未使用；MDN 寫作 I'm a teapot（不要回這個碼）
  MISDIRECTED_REQUEST: 421, // 請求送到了不能處理它的伺服器
  UNPROCESSABLE_CONTENT: 422, // 格式正確，但語意上無法處理
  LOCKED: 423, // WebDAV：資源被鎖住
  FAILED_DEPENDENCY: 424, // WebDAV：前一個請求失敗，連帶失敗
  TOO_EARLY: 425, // 不願處理可能被重送（replay）的請求
  UPGRADE_REQUIRED: 426, // 要升級協定才處理
  PRECONDITION_REQUIRED: 428, // 要求用條件式請求，避免蓋掉別人的修改
  TOO_MANY_REQUESTS: 429, // 短時間內請求太多（限流）
  REQUEST_HEADER_FIELDS_TOO_LARGE: 431, // 請求標頭太大
  UNAVAILABLE_FOR_LEGAL_REASONS: 451, // 因法律因素無法提供

  // ---- 5xx 伺服器端的問題 ----
  INTERNAL_SERVER_ERROR: 500, // 伺服器遇到不知道怎麼處理的狀況 [本專案：資料庫等意外]
  NOT_IMPLEMENTED: 501, // 伺服器不支援這個請求方法
  BAD_GATEWAY: 502, // 當閘道時收到上游的無效回應
  SERVICE_UNAVAILABLE: 503, // 暫時無法處理（維護、過載）
  GATEWAY_TIMEOUT: 504, // 當閘道時等不到上游回應
  HTTP_VERSION_NOT_SUPPORTED: 505, // 不支援這個 HTTP 版本
  VARIANT_ALSO_NEGOTIATES: 506, // 伺服器內容協商的設定錯誤
  INSUFFICIENT_STORAGE: 507, // WebDAV：儲存空間不足
  LOOP_DETECTED: 508, // WebDAV：偵測到無限迴圈
  NOT_EXTENDED: 510, // 需要的 HTTP 擴充不支援；IANA 標示已廢止
  NETWORK_AUTHENTICATION_REQUIRED: 511, // 要先通過驗證才能使用這個網路
})
