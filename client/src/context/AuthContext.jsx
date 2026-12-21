import { createContext, useCallback, useContext, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/authApi.js';

const AuthContext = createContext(null);
const AUTH_QUERY_KEY = ['auth', 'me'];

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const logoutRequestRef = useRef(null);
  const sessionQuery = useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: async () => {
      try {
        const response = await authApi.getMe();
        return response.data.user;
      } catch (error) {
        if (error.status === 401 || error.status === 403) return null;
        throw error;
      }
    },
    retry: false,
    staleTime: 60_000,
  });

  const setUser = useCallback(
    (user) => queryClient.setQueryData(AUTH_QUERY_KEY, user),
    [queryClient],
  );

  const login = useCallback(async (credentials) => {
    const response = await authApi.login(credentials);
    setUser(response.data.user);
    return response.data.user;
  }, [setUser]);

  const register = useCallback(async (details) => {
    const response = await authApi.register(details);
    setUser(response.data.user);
    return response.data.user;
  }, [setUser]);

  const logout = useCallback(async () => {
    if (logoutRequestRef.current) return logoutRequestRef.current;

    logoutRequestRef.current = authApi.logout()
      .then(() => {
        // Keep the active session query mounted so its observer immediately sees logout.
        queryClient.setQueryData(AUTH_QUERY_KEY, null);
        queryClient.removeQueries({
          predicate: (query) => query.queryKey[0] !== AUTH_QUERY_KEY[0],
        });
      })
      .finally(() => {
        logoutRequestRef.current = null;
      });

    return logoutRequestRef.current;
  }, [queryClient]);

  const value = {
    user: sessionQuery.data ?? null,
    isLoading: sessionQuery.isPending,
    sessionError: sessionQuery.error ?? null,
    isAuthenticated: Boolean(sessionQuery.data),
    login,
    register,
    logout,
    refreshUser: sessionQuery.refetch,
    updateUser: setUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
