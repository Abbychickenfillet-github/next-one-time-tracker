import useSWR from 'swr'
import useSWRMutation from 'swr/mutation'
import { refreshOnce, shouldTryRefresh } from '@/lib/auth-refresh' // Access Token 過期時自動換發
// 後端callAPI的路徑被封裝過

/**
 * 包裝 fetch：回 401（Unauthorized，未授權：Access Token 不存在或已過期）時，
 * 先換發一次 token，成功就把同一個請求再送一次
 * @param {string} url 請求網址
 * @param {RequestInit} options fetch 的設定（method、headers、body、credentials…）
 * @returns {Promise<Response>} 最後一次請求的回應
 */
const fetchWithRefresh = async (url, options) => {
  const response = await fetch(url, options) // 第一次送出
  // 不是 401，或這個網址（例如登入）不適合換發：直接回傳
  if (response.status !== 401 || !shouldTryRefresh(url)) return response
  // 換發成功（或別的分頁剛換好）：用新的 cookie 重送一次；body 是字串或 FormData，可以重複使用
  if (await refreshOnce()) return fetch(url, options)
  // 換發失敗：把原本的 401 原樣交給呼叫者，讓畫面當作「未登入」處理
  return response
}
// 檢查value是否為JSON字串
const isJsonString = (value) => {
  try {
    JSON.parse(value)
    // eslint-disable-next-line
  } catch (e) {
    return false
  }
  return true
}

// 檢查value是否為純物件
const isPlainObject = (value) => value?.constructor === Object

// 透過useSWRMutation來進行新增、更新、刪除
// args的格式為: { id: 1, data: { username: 'john' } }
// 例如: trigger({ id: 1, data: { username: 'john' } })
// POST方法不需要id，PUT、DELETE方法需要id
export const mutateFetcher =
  (method) =>
  (url, { arg }) => {
    // 設定fetch的headers
    const headers = {
      Accept: 'application/json',
    }

    let body = ''
    let fetchUrl = url
    const id = arg?.id
    const data = arg?.data

    // 檢查arg是否為JSON字串，直接傳送data
    if (isJsonString(data)) {
      body = data
      headers['Content-Type'] = 'application/json'
    }

    // 檢查data是否為純物件，將data轉換為JSON字串後傳送
    if (isPlainObject(data) && method !== 'DELETE') {
      body = JSON.stringify(data)
      headers['Content-Type'] = 'application/json'
    }

    // 檢查arg是否為FormData，直接傳送arg
    if (data instanceof FormData) {
      body = data
      // 不需要設定FormData的Content-Type，fetch會自動設定
    }

    // DELETE方法需要將arg.id加到url上(或用查詢字串…), DELETE方法不能有body
    if (method === 'DELETE') {
      fetchUrl = url + `/${id}`
      body = undefined
    }

    // GET方法不需要body，也不需要id, 直接傳送url
    if (method === 'GET') {
      fetchUrl = url
      body = undefined
    }

    // PUT方法需要將arg.id加到url上(或用查詢字串…)
    // 有可能有特殊情況沒有id，所以要判斷是否有id
    if (method === 'PUT') {
      fetchUrl = `${url}${id ? `/${id}` : ''}`
    }

    return fetchWithRefresh(fetchUrl, {
      method,
      // 讓fetch能夠傳送cookie, set withCredentials
      credentials: 'include',
      headers,
      body,
    })
  }

// GET方法
export const fetcher = (...args) => {
  // 設定fetch的headers
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  // args[0]是url，這裡不用加上serverURL
  let fetchUrl = args[0]
  const method = 'GET'

  return fetchWithRefresh(fetchUrl, {
    // 讓fetch能夠傳送cookie, set withCredentials
    credentials: 'include',
    method,
    headers,
  }).then((res) => res.json())
}

export function useMutation(url = '', method = 'POST') {
  // 這個 hook 在元件 render 時執行，只做「設定」，不送請求：
  //   mutateFetcher(method) 做出「之後要怎麼送」的函式；useSWRMutation 把 url 和這個函式存起來，回傳 trigger
  //   真正送請求要等呼叫 trigger（例如 use-user.js 的 register 裡 await trigger({ data })）
  const fetcher = mutateFetcher(method)
  const { trigger, data, error, isMutating } = useSWRMutation(url, fetcher)

  return {
    trigger,
    data,
    error,
    isError: !!error,
    isMutating,
  }
}

// 透過useSWR來取得列表
export function useQuery(url) {
  const { data, error, isLoading, mutate } = useSWR(url, fetcher)

  return {
    data,
    error,
    isLoading,
    mutate,
    isError: !!error,
  }
}
