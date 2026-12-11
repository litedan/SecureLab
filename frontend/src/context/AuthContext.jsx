/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, clearSessionHint, hasSessionHint } from '../api/client.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [initializing, setInitializing] = useState(true)

  useEffect(() => {
    let cancelled = false

    async function bootstrap() {
      if (!hasSessionHint()) {
        setInitializing(false)
        return
      }

      try {
        const { data } = await api.get('/auth/me')
        if (!cancelled) setUser(data.user)
      } catch {
        if (!cancelled) setUser(null)
      } finally {
        if (!cancelled) setInitializing(false)
      }
    }

    bootstrap()

    const handleSessionExpired = () => setUser(null)
    window.addEventListener('securelab:session-expired', handleSessionExpired)

    return () => {
      cancelled = true
      window.removeEventListener('securelab:session-expired', handleSessionExpired)
    }
  }, [])

  const login = useCallback(async ({ email, password }) => {
    const { data } = await api.post('/auth/login', { email, password })
    setUser(data.user)
    return data.user
  }, [])

  const register = useCallback(async ({ email, password, full_name }) => {
    const { data } = await api.post('/auth/register', { email, password, full_name })
    setUser(data.user)
    return data.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      // Даже если сервер недоступен, локальное состояние сбрасываем.
    } finally {
      clearSessionHint()
      setUser(null)
    }
  }, [])

  // Обновляет данные пользователя после изменения профиля или аватара.
  const updateUser = useCallback((patch) => {
    setUser((current) => {
      if (!current) return current
      return typeof patch === 'function' ? patch(current) : { ...current, ...patch }
    })
  }, [])

  const value = useMemo(
    () => ({ user, initializing, login, register, logout, updateUser }),
    [user, initializing, login, register, logout, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth должен использоваться внутри AuthProvider')
  }
  return context
}
