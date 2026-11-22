/**
 * Base64url 編碼與解碼工具（只在 Node.js 伺服器端使用，Buffer 是 Node 內建物件）
 *
 * Base64url 和標準 Base64 只差三個字元：
 *   + 換成 -、/ 換成 _、拿掉結尾補位的 =
 * 換完的字元都能直接放進網址，不需要再做百分比編碼。
 * JWT 的 header 和 payload 就是用 Base64url 編碼的。
 *
 * 注意：編碼不是加密，任何人都能解回原文，不要拿它來藏敏感資料。
 */

/**
 * 把一般字串編碼成 Base64url
 * @param {string} text 要編碼的原始字串，可以包含中文
 * @returns {string} Base64url 字串，例如 '{"alg":"HS256"}' 會變成 'eyJhbGciOiJIUzI1NiJ9'
 */
export function encodeBase64url(text) {
  return Buffer.from(text, 'utf8') // 先轉成 UTF-8 bytes，中文才不會出錯（瀏覽器的 btoa 遇到中文會報錯）
    .toString('base64url') // Node 15.7 之後內建 base64url，不必自己替換 + / =
}

/**
 * 把 Base64url 字串解回一般字串
 * @param {string} encoded Base64url 字串
 * @returns {string} 解碼後的原始字串
 */
export function decodeBase64url(encoded) {
  return Buffer.from(encoded, 'base64url') // 讀入時把 - _ 當成 Base64url 字母表，缺少的 = 會自動補回
    .toString('utf8')
}

/**
 * 不驗章，直接把 JWT 的 header 和 payload 解成物件，只能用來除錯或顯示
 * @param {string} token JWT 字串，格式為 header.payload.signature
 * @returns {{ header: object, payload: object, signature: string }} 解出來的三段
 */
export function peekJwt(token) {
  const [headerPart, payloadPart, signature] = token.split('.') // JWT 用句點分成三段
  return {
    header: JSON.parse(decodeBase64url(headerPart)),
    payload: JSON.parse(decodeBase64url(payloadPart)),
    signature, // 第 3 段是 HMAC 算出來的二進位資料，編碼後保持原樣，不解成文字
  }
}
