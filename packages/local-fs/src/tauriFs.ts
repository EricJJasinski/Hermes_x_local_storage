/**
 * Filesystem operations via custom Rust commands (std::fs).
 * Bypasses tauri-plugin-fs and its scope system entirely.
 */
import { invoke } from '@tauri-apps/api/core';

export async function exists(path: string): Promise<boolean> {
  return invoke<boolean>('fs_exists', { path });
}

export async function readTextFile(path: string): Promise<string> {
  return invoke<string>('fs_read_text_file', { path });
}

export async function writeTextFile(path: string, contents: string): Promise<void> {
  await invoke('fs_write_text_file', { path, contents });
}

export async function readDir(path: string): Promise<Array<{ name: string; isDirectory: boolean }>> {
  return invoke<Array<{ name: string; isDirectory: boolean }>>('fs_read_dir', { path });
}

export async function mkdir(path: string, options?: { recursive?: boolean }): Promise<void> {
  await invoke('fs_mkdir', { path, recursive: options?.recursive ?? false });
}

export async function remove(path: string, options?: { recursive?: boolean }): Promise<void> {
  await invoke('fs_remove', { path, recursive: options?.recursive ?? false });
}

export async function rename(from: string, to: string): Promise<void> {
  await invoke('fs_rename', { from, to });
}
