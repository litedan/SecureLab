import axios from 'axios'

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api'

export const SESSION_HINT_COOKIE = 'securelab_session'

// Несекретный маркер: сервер ставит его вместе с httpOnly-токенами, чтобы
// клиент знал о наличии сессии, не пытаясь прочитать сами токены.
export function hasSessionHint() {
  return document.cookie
    .split('; ')
    .some((item) => item.startsWith(`${SESSION_HINT_COOKIE}=`))
}

export function clearSessionHint() {
  document.cookie = `${SESSION_HINT_COOKIE}=; Max-Age=0; path=/`
}

// Токены живут в httpOnly-cookie и недоступны JavaScript. Для браузерных
// запросов достаточно отправлять cookie вместе с запросом.
export const api = axios.create({
  baseURL,
  timeout: 20000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

let refreshRequest = null

const isAuthEndpoint = (url = '') =>
  /\/auth\/(login|register|refresh|logout)$/.test(url)

function refreshSession() {
  if (!refreshRequest) {
    refreshRequest = axios
      .post(
        `${baseURL}/auth/refresh`,
        {},
        {
          withCredentials: true,
          timeout: 20000,
          headers: { 'Content-Type': 'application/json' },
        },
      )
      .finally(() => {
        refreshRequest = null
      })
  }
  return refreshRequest
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config
    const status = error.response?.status

    if (status !== 401 || !original || original._retry || isAuthEndpoint(original.url)) {
      return Promise.reject(error)
    }

    original._retry = true

    try {
      await refreshSession()
      return api(original)
    } catch (refreshError) {
      clearSessionHint()
      window.dispatchEvent(new Event('securelab:session-expired'))
      return Promise.reject(refreshError)
    }
  },
)

export function getApiErrorMessage(
  error,
  fallback = 'Что-то пошло не так. Попробуйте ещё раз.',
) {
  return error?.response?.data?.message || error?.message || fallback
}

export function getApiFieldErrors(error) {
  return error?.response?.data?.fields || {}
}
