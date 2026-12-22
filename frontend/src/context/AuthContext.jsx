/**
 * AuthContext — current user + shop, loaded once from /api/auth/me.
 * Holds the only copy of auth state the SPA trusts; the httpOnly cookie is the
 * real credential, this is just a cache of who it belongs to.
 * Author: Muhammad Hashir Javed
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { authApi } from '../api/endpoints.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [shop, setShop] = useState(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const { user, shop } = await authApi.me()
      setUser(user)
      setShop(shop)
    } catch {
      setUser(null)
      setShop(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const login = useCallback(async (email, password) => {
    const { user, shop } = await authApi.login(email, password)
    setUser(user)
    setShop(shop)
    return { user, shop }
  }, [])

  const register = useCallback(async (email, password) => {
    const { user, shop } = await authApi.register(email, password)
    setUser(user)
    setShop(shop)
    return { user, shop }
  }, [])

  const logout = useCallback(async () => {
    try { await authApi.logout() } catch { /* ignore */ }
    setUser(null)
    setShop(null)
  }, [])

  const value = { user, shop, loading, login, register, logout, refresh, setShop }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
