import type { DataSourceAdapter } from '@hermes/api';
import type { WritingProject, WritingStatus, AssistantMessage, Highlight } from '@hermes/api';
import {
  readTextFile,
  writeTextFile,
  readDir,
  mkdir,
  remove,
  exists,
} from './tauriFs';

const HERMES_SIDECAR = '.hermes';
const NOTES_DIR = 'notes';
const SECTION_DELIMITER = '\n\n---\n\n';

// Tab keys matching PageTabs
const TAB_KEYS = ['coral', 'amber', 'sage', 'sky', 'lavender'];

interface NoteMeta {
  id: string;
  subtitle: string;
  status: WritingStatus;
  highlights: Highlight[];
  createdAt: string;
  updatedAt: string;
}

function now(): string {
  return new Date().toISOString();
}

function joinPath(...parts: string[]): string {
  return parts.join('/');
}

function sanitizeFileName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200) || 'Untitled';
}

/**
 * Derive a stable hash for sidecar filenames from a note's file path.
 * Uses a simple string hash to avoid collisions.
 */
function hashPath(filePath: string): string {
  let hash = 0;
  for (let i = 0; i < filePath.length; i++) {
    const char = filePath.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0; // Convert to 32-bit int
  }
  return Math.abs(hash).toString(36);
}

/**
 * Split markdown content into tab sections using `---` delimiter.
 * If no delimiter found, entire content goes into first tab.
 */
function splitIntoSections(content: string): Record<string, string> {
  const sections = content.split(/\n\n---\n\n/);
  const pages: Record<string, string> = {};
  for (let i = 0; i < TAB_KEYS.length; i++) {
    pages[TAB_KEYS[i]] = (sections[i] ?? '').trim();
  }
  return pages;
}

/**
 * Join tab sections back into a single markdown string with `---` delimiters.
 * Trailing empty sections are omitted for clean files.
 */
function joinSections(pages: Record<string, string>): string {
  const sections = TAB_KEYS.map((key) => pages[key] ?? '');
  // Trim trailing empty sections
  let lastNonEmpty = -1;
  for (let i = sections.length - 1; i >= 0; i--) {
    if (sections[i].trim()) {
      lastNonEmpty = i;
      break;
    }
  }
  if (lastNonEmpty === -1) return '';
  return sections.slice(0, lastNonEmpty + 1).join(SECTION_DELIMITER);
}

/**
 * Extract title from filename (strip .md extension).
 */
function titleFromFilename(filename: string): string {
  return filename.replace(/\.md$/, '');
}

// Shared helpers used by both createNoteAdapter and ensureNoteRegistered

async function _ensureDir(path: string): Promise<void> {
  if (!(await exists(path))) {
    await mkdir(path, { recursive: true });
  }
}

async function _readJson<T>(path: string): Promise<T | null> {
  try {
    if (!(await exists(path))) return null;
    const raw = await readTextFile(path);
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function _writeJson(path: string, data: unknown): Promise<void> {
  await writeTextFile(path, JSON.stringify(data, null, 2));
}

/**
 * Ensure a .md file has sidecar metadata. Creates it if missing.
 * Returns the projectId for the file.
 */
export async function ensureNoteRegistered(vaultPath: string, filePath: string): Promise<string> {
  const sidecarRoot = joinPath(vaultPath, HERMES_SIDECAR, NOTES_DIR);
  const hash = hashPath(filePath);
  const metaFilePath = joinPath(sidecarRoot, `${hash}.json`);

  const existing = await _readJson<NoteMeta>(metaFilePath);
  if (existing?.id) return existing.id;

  // Create new sidecar metadata
  await _ensureDir(sidecarRoot);
  const id = crypto.randomUUID();
  const timestamp = now();
  const meta: NoteMeta = {
    id,
    subtitle: '',
    status: 'interview',
    highlights: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await _writeJson(metaFilePath, meta);
  return id;
}

export function createNoteAdapter(vaultPath: string): DataSourceAdapter {
  const sidecarRoot = joinPath(vaultPath, HERMES_SIDECAR, NOTES_DIR);

  function metaPath(noteHash: string): string {
    return joinPath(sidecarRoot, `${noteHash}.json`);
  }

  function conversationPath(noteHash: string): string {
    return joinPath(sidecarRoot, `${noteHash}.conversation.json`);
  }

  /**
   * Recursively scan vault for .md files and return their paths.
   */
  async function scanMdFiles(dir?: string, depth = 0): Promise<Array<{ name: string; path: string }>> {
    if (depth > 5) return [];
    const scanDir = dir ?? vaultPath;

    let entries: Array<{ name: string; isDirectory: boolean }>;
    try {
      entries = await readDir(scanDir);
    } catch {
      return [];
    }

    const files: Array<{ name: string; path: string }> = [];
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = joinPath(scanDir, entry.name);

      if (entry.isDirectory) {
        // Recurse into subdirectories
        const nested = await scanMdFiles(fullPath, depth + 1);
        files.push(...nested);
      } else if (entry.name.endsWith('.md')) {
        files.push({ name: entry.name, path: fullPath });
      }
    }
    return files;
  }

  /**
   * Build a mapping from project ID to file path by scanning sidecar metadata.
   */
  async function buildIdToFileMap(): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const files = await scanMdFiles();

    for (const file of files) {
      const hash = hashPath(file.path);
      const meta = await _readJson<NoteMeta>(metaPath(hash));
      if (meta?.id) {
        map.set(meta.id, file.path);
      }
    }
    return map;
  }

  async function getFileForProject(projectId: string): Promise<string | null> {
    const map = await buildIdToFileMap();
    return map.get(projectId) ?? null;
  }

  async function readNoteAsProject(filePath: string): Promise<WritingProject | null> {
    try {
      if (!(await exists(filePath))) return null;
    } catch {
      return null;
    }

    const filename = filePath.split('/').pop() ?? 'Untitled.md';
    const hash = hashPath(filePath);
    const meta = await _readJson<NoteMeta>(metaPath(hash));

    let content: string;
    try {
      content = await readTextFile(filePath);
    } catch {
      return null;
    }

    const pages = splitIntoSections(content);
    const title = titleFromFilename(filename);
    const timestamp = now();

    // If no sidecar metadata exists, create it
    const id = meta?.id ?? crypto.randomUUID();
    if (!meta) {
      await _ensureDir(sidecarRoot);
      const newMeta: NoteMeta = {
        id,
        subtitle: '',
        status: 'interview',
        highlights: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await _writeJson(metaPath(hash), newMeta);
    }

    return {
      id: meta?.id ?? id,
      userId: 'local-user',
      title,
      subtitle: meta?.subtitle ?? '',
      status: meta?.status ?? 'interview',
      content: '',
      pages,
      highlights: meta?.highlights ?? [],
      published: false,
      shortId: null,
      slug: null,
      authorName: '',
      publishedTabs: [],
      publishedPages: {},
      publishedAt: null,
      createdAt: meta?.createdAt ?? timestamp,
      updatedAt: meta?.updatedAt ?? timestamp,
    };
  }

  return {
    async fetchProjects(): Promise<WritingProject[]> {
      const files = await scanMdFiles();
      const projects: WritingProject[] = [];

      for (const file of files) {
        const project = await readNoteAsProject(file.path);
        if (project) projects.push(project);
      }

      projects.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      return projects;
    },

    async fetchProject(projectId: string): Promise<WritingProject | null> {
      const filePath = await getFileForProject(projectId);
      if (!filePath) return null;
      return readNoteAsProject(filePath);
    },

    async createProject(title: string, _userId: string): Promise<WritingProject> {
      const filename = `${sanitizeFileName(title)}.md`;
      const filePath = joinPath(vaultPath, filename);

      // Write empty .md file
      await writeTextFile(filePath, '');

      // Create sidecar metadata
      await _ensureDir(sidecarRoot);
      const id = crypto.randomUUID();
      const timestamp = now();
      const meta: NoteMeta = {
        id,
        subtitle: '',
        status: 'interview',
        highlights: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      const hash = hashPath(filePath);
      await _writeJson(metaPath(hash), meta);

      return {
        id,
        userId: 'local-user',
        title,
        subtitle: '',
        status: 'interview',
        content: '',
        pages: Object.fromEntries(TAB_KEYS.map((k) => [k, ''])),
        highlights: [],
        published: false,
        shortId: null,
        slug: null,
        authorName: '',
        publishedTabs: [],
        publishedPages: {},
        publishedAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
    },

    async updateProject(
      projectId: string,
      updates: Partial<{ title: string; subtitle: string; status: WritingStatus }>,
    ): Promise<WritingProject> {
      const filePath = await getFileForProject(projectId);
      if (!filePath) throw new Error('Project not found');

      const hash = hashPath(filePath);
      const meta = await _readJson<NoteMeta>(metaPath(hash));
      if (!meta) throw new Error('Project metadata not found');

      // Update sidecar metadata
      const timestamp = now();
      const updatedMeta: NoteMeta = {
        ...meta,
        ...(updates.subtitle !== undefined && { subtitle: updates.subtitle }),
        ...(updates.status !== undefined && { status: updates.status }),
        updatedAt: timestamp,
      };

      // Handle title rename → rename the .md file
      let newFilePath = filePath;
      if (updates.title && updates.title !== titleFromFilename(filePath.split('/').pop() ?? '')) {
        const newFilename = `${sanitizeFileName(updates.title)}.md`;
        newFilePath = joinPath(vaultPath, newFilename);

        if (filePath !== newFilePath) {
          // Tauri FS doesn't have rename — copy content + delete old
          const content = await readTextFile(filePath);
          await writeTextFile(newFilePath, content);
          await remove(filePath);

          // Move sidecar: old hash → new hash
          const newHash = hashPath(newFilePath);
          await _ensureDir(sidecarRoot);
          await _writeJson(metaPath(newHash), updatedMeta);

          // Move conversation if exists
          const oldConv = await _readJson<AssistantMessage[]>(conversationPath(hash));
          if (oldConv) {
            await _writeJson(conversationPath(newHash), oldConv);
          }

          // Clean up old sidecar files
          try { await remove(metaPath(hash)); } catch { /* ok */ }
          try { await remove(conversationPath(hash)); } catch { /* ok */ }
        } else {
          await _writeJson(metaPath(hash), updatedMeta);
        }
      } else {
        await _writeJson(metaPath(hash), updatedMeta);
      }

      const result = await readNoteAsProject(newFilePath);
      if (!result) throw new Error('Project not found after update');
      return result;
    },

    async deleteProject(projectId: string): Promise<void> {
      const filePath = await getFileForProject(projectId);
      if (!filePath) return;

      const hash = hashPath(filePath);

      // Delete the .md file
      try { await remove(filePath); } catch { /* ok */ }

      // Delete sidecar files
      try { await remove(metaPath(hash)); } catch { /* ok */ }
      try { await remove(conversationPath(hash)); } catch { /* ok */ }
    },

    async savePages(projectId: string, pages: Record<string, string>): Promise<void> {
      const filePath = await getFileForProject(projectId);
      if (!filePath) return;

      // Join sections and write back to .md file
      const content = joinSections(pages);
      await writeTextFile(filePath, content);

      // Update timestamp
      const hash = hashPath(filePath);
      const meta = await _readJson<NoteMeta>(metaPath(hash));
      if (meta) {
        meta.updatedAt = now();
        await _writeJson(metaPath(hash), meta);
      }
    },

    async saveContent(projectId: string, content: string): Promise<void> {
      const filePath = await getFileForProject(projectId);
      if (!filePath) return;

      // Write content directly to file
      await writeTextFile(filePath, content);

      const hash = hashPath(filePath);
      const meta = await _readJson<NoteMeta>(metaPath(hash));
      if (meta) {
        meta.updatedAt = now();
        await _writeJson(metaPath(hash), meta);
      }
    },

    async saveHighlights(projectId: string, highlights: Highlight[]): Promise<void> {
      const filePath = await getFileForProject(projectId);
      if (!filePath) return;

      const hash = hashPath(filePath);
      const meta = await _readJson<NoteMeta>(metaPath(hash));
      if (meta) {
        meta.highlights = highlights;
        meta.updatedAt = now();
        await _writeJson(metaPath(hash), meta);
      }
    },

    async fetchConversation(projectId: string): Promise<AssistantMessage[]> {
      const filePath = await getFileForProject(projectId);
      if (!filePath) return [];

      const hash = hashPath(filePath);
      return (await _readJson<AssistantMessage[]>(conversationPath(hash))) ?? [];
    },

    async saveConversation(projectId: string, messages: AssistantMessage[]): Promise<void> {
      const filePath = await getFileForProject(projectId);
      if (!filePath) return;

      await _ensureDir(sidecarRoot);
      const hash = hashPath(filePath);
      await _writeJson(conversationPath(hash), messages);
    },
  };
}
