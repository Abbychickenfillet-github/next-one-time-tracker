// ========================================
// 測試：登入錯誤碼與狀態碼對照（lib/login-error.js）、前端取錯誤訊息（lib/api-error.js）
// ========================================
// 這兩個都是純函式（不碰資料庫、不碰網路），所以不需要假物件
import { LOGIN_ERROR, getLoginErrorStatus } from '../lib/login-error.js'
import { getApiErrorMessage } from '../lib/api-error.js'

describe('getLoginErrorStatus：錯誤碼 → HTTP 狀態碼', () => {
  // test.each：同一個測試用多組資料各跑一次，%s 會換成第一欄的值
  test.each([
    [LOGIN_ERROR.INVALID_PARAMS, 400], // Bad Request：欄位格式錯
    [LOGIN_ERROR.USER_NOT_FOUND, 401], // Unauthorized：會員不存在
    [LOGIN_ERROR.WRONG_PASSWORD, 401], // Unauthorized：密碼錯誤
    [LOGIN_ERROR.SYSTEM_ERROR, 500], // Internal Server Error：系統錯誤
  ])('%s → %i', (code, expectedStatus) => {
    expect(getLoginErrorStatus(code)).toBe(expectedStatus)
  })

  test('沒有 code 或不認得的 code → 500（寧可當系統錯誤，也不誤報成密碼錯誤）', () => {
    expect(getLoginErrorStatus(undefined)).toBe(500)
    expect(getLoginErrorStatus('SOMETHING_NEW')).toBe(500)
  })
})

describe('getApiErrorMessage：從 axios 錯誤取出要給使用者看的字', () => {
  test('後端有回 message → 用後端的（例如「密碼錯誤」），不是 axios 的英文訊息', () => {
    const axiosError = {
      message: 'Request failed with status code 401',
      response: { status: 401, data: { status: 'error', message: '密碼錯誤' } },
    }
    expect(getApiErrorMessage(axiosError)).toBe('密碼錯誤')
  })

  test('伺服器有回應但不是我們的 JSON 格式（例如 HTML 錯誤頁）→ 退回 error.message', () => {
    const axiosError = {
      message: 'Request failed with status code 500',
      response: { status: 500, data: '<html>Internal Server Error</html>' },
    }
    expect(getApiErrorMessage(axiosError)).toBe(
      'Request failed with status code 500'
    )
  })

  test('網路斷線（沒有 response）→ 用 error.message', () => {
    expect(getApiErrorMessage({ message: 'Network Error' })).toBe(
      'Network Error'
    )
  })

  test('什麼都沒有 → 用呼叫者給的預設訊息', () => {
    expect(getApiErrorMessage(undefined, '登入失敗，請檢查帳號密碼')).toBe(
      '登入失敗，請檢查帳號密碼'
    )
  })
})
