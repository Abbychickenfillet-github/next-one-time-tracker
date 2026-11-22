import { jest } from '@jest/globals'
import jwt from 'jsonwebtoken'

// 這個檔案只能在伺服器端使用，測試時略過檢查
jest.unstable_mockModule('server-only', () => ({}))

// 用記憶體取代 iron-session，直接控制 LINE_LOGIN 暫存的 state / nonce
const store = { session: null, deleted: 0 }
jest.unstable_mockModule('../lib/iron-session.js', () => ({
  getSession: jest.fn(async () => store.session),
  setSession: jest.fn(),
  deleteSession: jest.fn(async () => {
    store.deleted += 1
  }),
}))

const { default: LineLogin } = await import('../lib/line-login.js')

const CHANNEL_ID = '1234567890'
const CHANNEL_SECRET = 'test-channel-secret-test-channel-secret'
const STATE = 'state-abc'
const NONCE = 'nonce-xyz'

const makeLogin = () =>
  new LineLogin({
    channel_id: CHANNEL_ID,
    channel_secret: CHANNEL_SECRET,
    callback_url: 'http://localhost:3001/callback',
  })

// 簽一顆 LINE 風格的 id token，可用 overrides 覆蓋任何欄位
const signIdToken = (overrides = {}, secret = CHANNEL_SECRET) =>
  jwt.sign(
    {
      iss: 'https://access.line.me',
      aud: CHANNEL_ID,
      sub: 'U123',
      nonce: NONCE,
      ...overrides,
    },
    secret,
    { algorithm: 'HS256', expiresIn: '5m' }
  )

// 替換 issueAccessToken，不真的打 LINE
const withTokenResponse = (login, response) => {
  login.issueAccessToken = jest.fn(async () => response)
  return login
}

beforeEach(() => {
  store.session = { line_login_state: STATE, line_login_nonce: NONCE }
  store.deleted = 0
})

describe('LineLogin.callback', () => {
  test('全部正確：回傳解碼後的 id_token，並刪除暫存', async () => {
    const login = withTokenResponse(makeLogin(), {
      access_token: 'at',
      id_token: signIdToken(),
    })

    const result = await login.callback('code', STATE)

    expect(result.id_token.sub).toBe('U123')
    expect(store.deleted).toBe(1)
  })

  test('id token 簽名錯誤：必須失敗', async () => {
    const login = withTokenResponse(makeLogin(), {
      access_token: 'at',
      id_token: signIdToken({}, 'another-secret-another-secret-123456'),
    })

    await expect(login.callback('code', STATE)).rejects.toThrow(
      'Verification of id token failed.'
    )
    expect(store.deleted).toBe(1)
  })

  test('id token 的 aud 不符：必須失敗', async () => {
    const login = withTokenResponse(makeLogin(), {
      access_token: 'at',
      id_token: signIdToken({ aud: 'other-channel' }),
    })

    await expect(login.callback('code', STATE)).rejects.toThrow(
      'Verification of id token failed.'
    )
  })

  test('nonce 不符：必須失敗', async () => {
    const login = withTokenResponse(makeLogin(), {
      access_token: 'at',
      id_token: signIdToken({ nonce: 'wrong-nonce' }),
    })

    await expect(login.callback('code', STATE)).rejects.toThrow(
      'Nonce does not match.'
    )
    expect(store.deleted).toBe(1)
  })

  test('id token 的 nonce 缺少：必須失敗', async () => {
    const login = withTokenResponse(makeLogin(), {
      access_token: 'at',
      id_token: signIdToken({ nonce: undefined }),
    })

    await expect(login.callback('code', STATE)).rejects.toThrow(
      'Nonce does not match.'
    )
  })

  test('回應沒有 id token：不能跳過驗證', async () => {
    const login = withTokenResponse(makeLogin(), { access_token: 'at' })

    await expect(login.callback('code', STATE)).rejects.toThrow(
      'Missing id token'
    )
  })

  test('LINE 回傳錯誤(沒有 access_token)：必須失敗', async () => {
    const login = withTokenResponse(makeLogin(), { error: 'invalid_grant' })

    await expect(login.callback('bad-code', STATE)).rejects.toThrow(
      'Failed to issue access token.'
    )
  })

  test('state 不符：必須失敗，且不會去換 token', async () => {
    const login = withTokenResponse(makeLogin(), {
      access_token: 'at',
      id_token: signIdToken(),
    })

    await expect(login.callback('code', 'other-state')).rejects.toThrow(
      'State does not match.'
    )
    expect(login.issueAccessToken).not.toHaveBeenCalled()
    expect(store.deleted).toBe(1)
  })

  test('沒有 LINE_LOGIN 暫存：必須失敗', async () => {
    store.session = null
    const login = withTokenResponse(makeLogin(), {
      access_token: 'at',
      id_token: signIdToken(),
    })

    await expect(login.callback('code', STATE)).rejects.toThrow(
      'Login session not found.'
    )
    expect(login.issueAccessToken).not.toHaveBeenCalled()
  })
})
