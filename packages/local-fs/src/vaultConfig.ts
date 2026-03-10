import { load } from '@tauri-apps/plugin-store';
import { open } from '@tauri-apps/plugin-dialog';

const STORE_FILE = 'hermes-settings.json';
const VAULT_PATH_KEY = 'vault_path';

let cachedPath: string | null = null;

export async function getVaultPath(): Promise<string | null> {
  if (cachedPath) return cachedPath;

  const store = await load(STORE_FILE);
  const path = await store.get<string>(VAULT_PATH_KEY);
  if (path) cachedPath = path;
  return path ?? null;
}

export async function setVaultPath(path: string): Promise<void> {
  const store = await load(STORE_FILE);
  await store.set(VAULT_PATH_KEY, path);
  await store.save();
  cachedPath = path;
}

const API_KEY_KEY = 'anthropic_api_key';

let cachedApiKey: string | null = null;

export async function getApiKey(): Promise<string | null> {
  if (cachedApiKey) return cachedApiKey;
  const store = await load(STORE_FILE);
  const key = await store.get<string>(API_KEY_KEY);
  if (key) cachedApiKey = key;
  return key ?? null;
}

export async function setApiKey(key: string): Promise<void> {
  const store = await load(STORE_FILE);
  await store.set(API_KEY_KEY, key);
  await store.save();
  cachedApiKey = key;
}

export async function pickVaultFolder(): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title: 'Choose your Obsidian vault folder',
  });

  if (typeof selected === 'string') {
    await setVaultPath(selected);
    return selected;
  }
  return null;
}
