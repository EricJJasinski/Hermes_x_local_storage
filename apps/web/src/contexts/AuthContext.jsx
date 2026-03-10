import { createContext, useState } from 'react';

export const AuthContext = createContext(null);

/**
 * Local-only AuthProvider — no Supabase, no login required.
 * Provides a fixed session so components that check `session` work seamlessly.
 */
export default function AuthProvider({ children }) {
  const [session] = useState({
    user: { id: 'local-user', email: 'local@hermes.app' },
    access_token: 'local',
  });

  return (
    <AuthContext.Provider value={{
      session,
      loading: false,
      authError: null,
      clearAuthError: () => {},
      signIn: () => Promise.resolve({ data: null, error: null }),
      signInWithGoogle: () => Promise.resolve({ data: null, error: null }),
      signOut: () => Promise.resolve(),
      updatePassword: () => Promise.resolve(),
    }}>
      {children}
    </AuthContext.Provider>
  );
}
