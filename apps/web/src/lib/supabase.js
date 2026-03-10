import {
  initPlatform,
  setDataSourceAdapter,
  createWebSessionStorageAdapter,
  createLocalStorageAdapter,
} from '@hermes/api';
import { IS_TAURI } from './platform';

const INIT_FLAG = '__hermes_api_initialized__';

export async function initWebApi() {
  if (globalThis[INIT_FLAG]) return;

  let anthropicKey;
  if (IS_TAURI) {
    try {
      const { getApiKey } = await import('@hermes/local-fs');
      anthropicKey = await getApiKey();
    } catch {
      // API key not set yet — user will configure in sidebar
    }
  }

  initPlatform({
    serverBaseUrl: import.meta.env.VITE_CHAT_API_URL || 'http://localhost:3003',
    storage: createWebSessionStorageAdapter(),
    ...(anthropicKey && { anthropicKey }),
  });

  if (IS_TAURI) {
    try {
      const { createNoteAdapter, getVaultPath, pickVaultFolder } = await import('@hermes/local-fs');

      let vaultPath = await getVaultPath();
      if (!vaultPath) {
        vaultPath = await pickVaultFolder();
      }

      if (vaultPath) {
        const adapter = createNoteAdapter(vaultPath);
        setDataSourceAdapter(adapter);
      }
    } catch (err) {
      console.warn('Failed to initialize filesystem adapter:', err);
    }
  } else {
    // Web mode: use localStorage adapter
    const adapter = createLocalStorageAdapter();
    setDataSourceAdapter(adapter);
  }

  globalThis[INIT_FLAG] = true;
}

export async function initOfflineAdapter(_userId) {
  // No-op in local mode — filesystem adapter is initialized in initWebApi
}

await initWebApi();

// Stub supabase export for any remaining references
export const supabase = {
  auth: {
    getSession: () => Promise.resolve({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    getUser: () => Promise.resolve({ data: { user: { id: 'local-user' } } }),
  },
};
