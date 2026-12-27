import { useCallback, useEffect, useMemo, useState } from 'react'
import { authApi, extractErrorMessage, getAuthToken, setAuthToken } from '../services/api'
import { AuthContext } from './auth'

function normalizeUser(apiUser) {
  const displayName = apiUser.username || apiUser.email || 'User'
  const initials = displayName
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'DL'

  return {
    id: apiUser.id,
    username: apiUser.username,
    name: displayName,
    email: apiUser.email,
    initials,
    role: 'Case owner',
    createdAt: apiUser.created_at,
    updatedAt: apiUser.updated_at,
    isActive: apiUser.is_active,
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(getAuthToken()))

  useEffect(() => {
    let active = true
    const token = getAuthToken()
    if (!token) {
      setLoading(false)
      return undefined
    }

    authApi
      .me()
      .then((apiUser) => {
        if (active) setUser(normalizeUser(apiUser))
      })
      .catch(() => {
        setAuthToken(null)
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (identifier, password) => {
    try {
      const tokenRes = await authApi.login(identifier.trim(), password)
      setAuthToken(tokenRes.access_token)
      const apiUser = await authApi.me()
      setUser(normalizeUser(apiUser))
      return { success: true }
    } catch (error) {
      setAuthToken(null)
      return {
        success: false,
        message: extractErrorMessage(error, 'Invalid username/email or password.'),
      }
    }
  }, [])

  const register = useCallback(async (username, email, password) => {
    try {
      await authApi.register({
        username: username.trim(),
        email: email.trim(),
        password,
      })
      const tokenRes = await authApi.login(username.trim(), password)
      setAuthToken(tokenRes.access_token)
      const apiUser = await authApi.me()
      setUser(normalizeUser(apiUser))
      return { success: true }
    } catch (error) {
      setAuthToken(null)
      return {
        success: false,
        message: extractErrorMessage(error, 'Could not create account.'),
      }
    }
  }, [])

  const logout = useCallback(() => {
    setAuthToken(null)
    setUser(null)
  }, [])

  const updateProfile = useCallback(async (values) => {
    const apiUser = await authApi.updateProfile(values)
    const normalized = normalizeUser(apiUser)
    setUser(normalized)
    return normalized
  }, [])

  const refreshUser = useCallback(async () => {
    const apiUser = await authApi.me()
    const normalized = normalizeUser(apiUser)
    setUser(normalized)
    return normalized
  }, [])

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      register,
      logout,
      updateProfile,
      refreshUser,
    }),
    [user, loading, login, register, logout, updateProfile, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

