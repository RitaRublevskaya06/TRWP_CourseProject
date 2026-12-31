import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  });

  useEffect(() => {
    if (!token) {
      setUser(null);
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      return;
    }
    localStorage.setItem('token', token);
    api('/api/auth/me', { token })
      .then((me) => {
        const normalized = { id: me.UserId, email: me.Email, fullName: me.FullName, roleId: me.RoleId };
        setUser(normalized);
        localStorage.setItem('user', JSON.stringify(normalized));
      })
      .catch((error) => {
        const text = String(error.message || '');
        if (text.includes('Сессия истекла') || text.includes('Authorization token') || text.includes('Unauthorized')) {
          setToken('');
          setUser(null);
        }
      });
  }, [token]);

  useEffect(() => {
    function onExpired() {
      setToken('');
      setUser(null);
    }
    window.addEventListener('auth-expired', onExpired);
    return () => window.removeEventListener('auth-expired', onExpired);
  }, []);

  async function login(email, password) {
    const data = await api('/api/auth/login', { method: 'POST', body: { email, password } });
    setToken(data.token);
    setUser(data.user);
    localStorage.setItem('user', JSON.stringify(data.user));
  }

  function logout() {
    setToken('');
    setUser(null);
  }

  async function refreshUser() {
    if (!token) return;
    const me = await api('/api/auth/me', { token });
    const normalized = {
      id: me.UserId,
      email: me.Email,
      fullName: me.FullName,
      roleId: me.RoleId
    };
    setUser(normalized);
    localStorage.setItem('user', JSON.stringify(normalized));
    return me;
  }

  const value = useMemo(() => ({ token, user, login, logout, refreshUser }), [token, user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
