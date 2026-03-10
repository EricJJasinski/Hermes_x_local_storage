export { createFilesystemAdapter } from './fsAdapter';
export { createNoteAdapter, ensureNoteRegistered } from './noteAdapter';
export { getVaultPath, setVaultPath, pickVaultFolder, getApiKey, setApiKey } from './vaultConfig';
export { readVaultTree, type VaultTreeNode } from './vaultTree';
export { mkdir, remove, rename, writeTextFile, exists } from './tauriFs';
