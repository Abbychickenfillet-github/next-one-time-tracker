// ========================================
// 取出「要給使用者看的錯誤訊息」（前端使用）
// ========================================
// 為什麼需要：axios 遇到 4xx／5xx 會 reject（丟出錯誤），
// 這時 error.message 只是英文的「Request failed with status code 401」；
// 後端真正想給使用者看的字（例如「密碼錯誤」）放在 error.response.data.message。

/**
 * 從 axios 的錯誤取出要顯示的訊息
 * @param {any} error catch 到的錯誤；axios 的錯誤會有 error.response（伺服器有回應時才有）
 * @param {string} [fallback] 什麼都取不到時的預設訊息
 * @returns {string} 優先順序：後端回的 message → error.message → fallback
 */
export const getApiErrorMessage = (
  error,
  fallback = '發生錯誤，請稍後再試'
) => {
  // ?.：可選串接，中間任何一層是 null／undefined 就整串回 undefined，不會丟錯
  const serverMessage = error?.response?.data?.message
  // 後端有給非空字串就用它
  if (typeof serverMessage === 'string' && serverMessage) return serverMessage
  // 沒有的話（例如網路斷線、伺服器回的不是 JSON），退回錯誤本身的訊息，再退回預設值
  return error?.message || fallback
}
