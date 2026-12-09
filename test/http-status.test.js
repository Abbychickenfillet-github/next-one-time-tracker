// ========================================
// 測試：HTTP 狀態碼常數表（lib/http-status.js）
// ========================================
import { HTTP_STATUS } from '../lib/http-status.js'

// IANA HTTP Status Code Registry（Last Updated 2025-09-15）已指派的 64 個碼，由小到大
const ASSIGNED_CODES = [
  100, 101, 102, 103, 104, // 1xx
  200, 201, 202, 203, 204, 205, 206, 207, 208, 226, // 2xx
  300, 301, 302, 303, 304, 305, 306, 307, 308, // 3xx
  400, 401, 402, 403, 404, 405, 406, 407, 408, 409, 410, 411, 412, 413, 414, // 4xx
  415, 416, 417, 418, 421, 422, 423, 424, 425, 426, 428, 429, 431, 451, // 4xx
  500, 501, 502, 503, 504, 505, 506, 507, 508, 510, 511, // 5xx
]

describe('HTTP_STATUS：狀態碼名稱 → 數字', () => {
  test('剛好是已指派的 64 個碼：沒有漏、沒有重複、沒有多', () => {
    // Object.values 取出所有數字；sort 的 (a, b) => a - b 代表由小到大排
    const codes = Object.values(HTTP_STATUS).sort((a, b) => a - b)
    expect(codes).toEqual(ASSIGNED_CODES)
  })

  test('用名稱可以拿到數字', () => {
    expect(HTTP_STATUS.ACCEPTED).toBe(202)
    expect(HTTP_STATUS.FORBIDDEN).toBe(403)
    expect(HTTP_STATUS.TOO_MANY_REQUESTS).toBe(429)
  })

  test('凍結的物件，不能在別的地方被改掉', () => {
    expect(Object.isFrozen(HTTP_STATUS)).toBe(true)
  })
})
