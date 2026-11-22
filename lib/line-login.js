'use strict'

import 'server-only' // 限制只能在伺服器端使用

import jwt from 'jsonwebtoken'
import secure_compare from 'secure-compare'
import crypto from 'crypto'
import { getSession, setSession, deleteSession } from './iron-session'

const api_version = 'v2.1'

/**
@class
*/
class LineLogin {
  /**
    @constructor
    @param {Object} options
    @param {String} options.channel_id - LINE Channel Id
    @param {String} options.channel_secret - LINE Channel secret
    @param {String} options.callback_url - LINE Callback URL
    @param {String} [options.scope="profile openid"] - Permission to ask user to approve. Supported values are "profile", "openid" and "email". To specify email, you need to request approval to LINE.
    @param {String} [options.prompt] - Used to force the consent screen to be displayed even if the user has already granted all requested permissions. Supported value is "concent".
    @param {String} [options.bot_prompt="normal"] - Displays an option to add a bot as a friend during login. Set value to either normal or aggressive. Supported values are "normal" and "aggressive".
    @param {Boolean} [options.verify_id_token=true] - Used to verify id token in token response. Default is true.
    @param {String} [options.endpoint="line.me"] - Test purpose only. Change API endpoint hostname.
    */
  constructor(options) {
    const required_params = ['channel_id', 'channel_secret', 'callback_url']
    const optional_params = [
      'scope',
      'prompt',
      'bot_prompt',
      'session_options',
      'verify_id_token',
      'endpoint',
    ]

    // Check if required parameters are all set.
    required_params.map((param) => {
      if (!options[param]) {
        throw new Error(`Required parameter ${param} is missing.`)
      }
    })

    // Check if configured parameters are all valid.
    Object.keys(options).map((param) => {
      if (
        !required_params.includes(param) &&
        !optional_params.includes(param)
      ) {
        throw new Error(`${param} is not a valid parameter.`)
      }
    })

    this.channel_id = options.channel_id
    this.channel_secret = options.channel_secret
    this.callback_url = options.callback_url
    this.scope = options.scope || 'profile openid'
    this.prompt = options.prompt
    this.bot_prompt = options.bot_prompt || 'normal'
    if (typeof options.verify_id_token === 'undefined') {
      this.verify_id_token = true
    } else {
      this.verify_id_token = options.verify_id_token
    }
    this.endpoint = options.endpoint || 'line.me'
  }

  // 用fetch來post一般表單資料(非json或FormData)
  fetchPost = async (url, form, hasResponseData = true) => {
    const formBody = Object.keys(form)
      .map(
        (key) => encodeURIComponent(key) + '=' + encodeURIComponent(form[key])
      )
      .join('&')

    return await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: formBody,
    }).then((res) => {
      // 除錯用
      // some API may not return json but return 200 status
      if (!hasResponseData && res.status === 200) return
      if (hasResponseData) return res.json()
    })
  }

  fetchGet = async (url, headers) => {
    return await fetch(url, {
      method: 'GET',
      headers: headers,
    }).then((res) => res.json())
  }
  /**
    Middlware to initiate OAuth2 flow by redirecting user to LINE authorization endpoint.
    Mount this middleware to the path you like to initiate authorization.
    @method
    @return {Function}
    */
  getAuthUrl = async () => {
    // 產生隨機state和nonce
    const state = LineLogin._random()
    const nonce = LineLogin._random()
    // 產生line登入網址
    const url = this.makeAuthUrl(state, nonce)
    // 記錄到session中 (use iron-session)
    await setSession('LINE_LOGIN', 'line_login_state', state)
    await setSession('LINE_LOGIN', 'line_login_nonce', nonce)

    // 回傳line登入網址
    return url
  }

  /**
    Middleware to handle callback after authorization.
    Mount this middleware to the path corresponding to the value of Callback URL in LINE Developers Console.
    */
  callback = async (code, state) => {
    // 得到session中的state和nonce，驗証用
    const session = await getSession('LINE_LOGIN')

    // state 與 nonce 只能用一次：不論驗證成功或失敗，最後都刪除，避免被重送
    try {
      if (!session?.line_login_state || !session?.line_login_nonce) {
        throw new Error('Authorization failed. Login session not found.')
      }

      if (
        typeof state !== 'string' ||
        !secure_compare(session.line_login_state, state)
      ) {
        throw new Error('Authorization failed. State does not match.')
      }

      const token_response = await this.issueAccessToken(code)

      // LINE 回傳錯誤時(例如 code 無效)沒有 access_token，直接視為失敗
      if (!token_response?.access_token) {
        throw new Error('Failed to issue access token.')
      }

      if (this.verify_id_token) {
        // 要求驗證 id token 時，沒有 id token 也算失敗，不能跳過驗證
        if (!token_response.id_token) {
          throw new Error('Verification of id token failed. Missing id token.')
        }

        let decoded_id_token
        try {
          decoded_id_token = jwt.verify(
            token_response.id_token,
            this.channel_secret,
            {
              audience: this.channel_id,
              issuer: 'https://access.line.me',
              algorithms: ['HS256'],
            }
          )
        } catch (exception) {
          // 如果有拋出例外exeption解譯器會停止執行並尋找例外處理的程式碼
          // 簽名、過期、aud、iss 任一不符都會到這裡，必須 throw 讓登入失敗
          throw new Error('Verification of id token failed.', {
            cause: exception,
          })
        }

        if (
          typeof decoded_id_token.nonce !== 'string' ||
          !secure_compare(decoded_id_token.nonce, session.line_login_nonce)
        ) {
          throw new Error('Nonce does not match.')
        }

        token_response.id_token = decoded_id_token
      }

      return token_response
    } finally {
      // delete session
      await deleteSession('LINE_LOGIN')
    }
  }

  /**
    Method to make authorization URL, ref:
    https://developers.line.biz/en/docs/line-login/integrate-line-login/#making-an-authorization-request
    @method
    @param {String} [nonce] - A string used to prevent replay attacks. This value is returned in an ID token.
    @return {String}
    */
  makeAuthUrl(state, nonce) {
    const client_id = encodeURIComponent(this.channel_id)
    const redirect_uri = encodeURIComponent(this.callback_url)
    const scope = encodeURIComponent(this.scope)
    // eslint-disable-next-line no-unused-vars
    const prompt = encodeURIComponent(this.prompt)
    const bot_prompt = encodeURIComponent(this.bot_prompt)

    let url = `https://access.${this.endpoint}/oauth2/${api_version}/authorize?response_type=code&client_id=${client_id}&redirect_uri=${redirect_uri}&scope=${scope}&bot_prompt=${bot_prompt}&state=${state}`

    if (this.prompt) url += `&prompt=${encodeURIComponent(this.prompt)}`
    if (nonce) url += `&nonce=${encodeURIComponent(nonce)}`

    return url
  }

  /**
    Method to retrieve access token using authorization code.
    https://developers.line.biz/en/reference/line-login/#issue-access-token
    @method
    @param {String} code - Authorization code
    @return {Object}
    */
  issueAccessToken = async (code) => {
    const url = `https://api.${this.endpoint}/oauth2/${api_version}/token`
    const form = {
      grant_type: 'authorization_code',
      code: code,
      redirect_uri: this.callback_url,
      client_id: this.channel_id,
      client_secret: this.channel_secret,
    }

    return await this.fetchPost(url, form)
  }

  /**
    Method to verify the access token.
    @method
    @param {String} access_token - Access token
    @return {Object}
    */
  verifyAccessToken = async (access_token) => {
    const url = `https://api.${
      this.endpoint
    }/oauth2/${api_version}/verify?access_token=${encodeURIComponent(
      access_token
    )}`

    // use fetch to get form data
    return await fetch(url).then((res) => res.json())
  }

  /**
    Method to get a new access token using a refresh token.
    @method
    @param {String} refresh_token - Refresh token.
    @return {Object}
    */
  refreshAccessToken = async (refresh_token) => {
    const url = `https://api.${this.endpoint}/oauth2/${api_version}/token`
    const form = {
      grant_type: 'refresh_token',
      refresh_token: refresh_token,
      client_id: this.channel_id,
      client_secret: this.channel_secret,
    }

    return await this.fetchPost(url, form)
  }

  /**
    Method to invalidate the access token.
    @method
    @param {String} access_token - Access token.
    @return {Null}
    */
  revokeAccessToken = async (access_token) => {
    const url = `https://api.${this.endpoint}/oauth2/${api_version}/revoke`
    const form = {
      access_token: access_token,
      client_id: this.channel_id,
      client_secret: this.channel_secret,
    }
    // use fetch to post form data and no response
    return await this.fetchPost(url, form, false)
  }

  /**
    Method to get user's display name, profile image, and status message.
    @method
    @param {String} access_token - Access token.
    @return {Object}
    */
  getUserProfile = async (access_token) => {
    const url = `https://api.${this.endpoint}/v2/profile`
    const headers = {
      Authorization: 'Bearer ' + access_token,
    }
    return await fetch(url, {
      method: 'GET',
      headers: headers,
    }).then((res) => res.json())
  }

  /**
    Method to get the friendship status of the user and the bot linked to your LNIE Login channel.
    @method
    @param {String} access_token - Access token.
    @return {Object}
    */
  getFriendshipStatus = async (access_token) => {
    const url = `https://api.${this.endpoint}/friendship/v1/status`
    const headers = {
      Authorization: 'Bearer ' + access_token,
    }
    return await fetch(url, {
      method: 'GET',
      headers: headers,
    }).then((res) => res.json())
  }

  /**
    Method to generate random string.
    @method
    @return {Number}
    */
  static _random() {
    return crypto.randomBytes(20).toString('hex')
  }
}

export default LineLogin
