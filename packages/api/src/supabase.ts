export type SupportedStorage = {
  getItem: (key: string) => string | null | Promise<string | null>;
  setItem: (key: string, value: string) => void | Promise<void>;
  removeItem: (key: string) => void | Promise<void>;
};

interface PlatformConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  authStorage: SupportedStorage;
  detectSessionInUrl: boolean;
}

let client: any = null;

export function initSupabase(config: PlatformConfig): any {
  if (client) return client;

  try {
    // Dynamic import so @supabase/supabase-js is optional
    const { createClient } = require('@supabase/supabase-js');
    client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        storage: config.authStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: config.detectSessionInUrl,
      },
    });
  } catch {
    // Supabase not available — create a no-op stub
    client = createStub();
  }

  return client;
}

function createStub() {
  const noop = () => Promise.resolve({ data: null, error: null });
  const query = () => ({
    select: () => query(),
    eq: () => query(),
    in: () => query(),
    order: () => query(),
    limit: () => query(),
    single: noop,
    maybeSingle: noop,
    insert: () => query(),
    update: () => query(),
    upsert: () => query(),
    delete: () => query(),
    then: (fn: any) => noop().then(fn),
  });
  return {
    from: () => query(),
    rpc: noop,
    auth: {
      getSession: () => Promise.resolve({ data: { session: null } }),
      getUser: () => Promise.resolve({ data: { user: { id: 'local-user' } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signInWithPassword: noop,
      signInWithOAuth: noop,
      signOut: noop,
      updateUser: noop,
      setSession: noop,
    },
  };
}

export function getSupabase(): any {
  if (!client) {
    client = createStub();
  }
  return client;
}

export function _resetSupabase(): void {
  client = null;
}
