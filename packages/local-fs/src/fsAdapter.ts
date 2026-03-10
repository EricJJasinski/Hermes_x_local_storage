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

const TAB_NAMES = ['coral', 'mint', 'navy', 'gold', 'lavender'];
const HERMES_DIR = '.hermes';
const META_FILE = 'meta.json';
const CONVERSATION_FILE = 'conversation.json';

interface ProjectMeta {
  id: string;
  title: string;
  subtitle: string;
  status: WritingStatus;
  highlights: Highlight[];
  createdAt: string;
  updatedAt: string;
}

function now(): string {
  return new Date().toISOString();
}

function sanitizeFolderName(name: string): string {
  return name
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200) || 'Untitled';
}

function joinPath(...parts: string[]): string {
  return parts.join('/');
}

export function createFilesystemAdapter(vaultPath: string): DataSourceAdapter {
  const hermesRoot = joinPath(vaultPath, 'Hermes');

  async function ensureDir(path: string): Promise<void> {
    if (!(await exists(path))) {
      await mkdir(path, { recursive: true });
    }
  }

  async function readJson<T>(path: string): Promise<T | null> {
    try {
      if (!(await exists(path))) return null;
      const raw = await readTextFile(path);
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async function writeJson(path: string, data: unknown): Promise<void> {
    await writeTextFile(path, JSON.stringify(data, null, 2));
  }

  async function getProjectFolders(): Promise<string[]> {
    await ensureDir(hermesRoot);
    const entries = await readDir(hermesRoot);
    const folders: string[] = [];
    for (const entry of entries) {
      if (entry.isDirectory && !entry.name.startsWith('.')) {
        folders.push(entry.name);
      }
    }
    return folders;
  }

  async function readProjectFromFolder(folderName: string): Promise<WritingProject | null> {
    const projectDir = joinPath(hermesRoot, folderName);
    const metaPath = joinPath(projectDir, HERMES_DIR, META_FILE);
    const meta = await readJson<ProjectMeta>(metaPath);
    if (!meta) return null;

    const pages: Record<string, string> = {};
    for (const tab of TAB_NAMES) {
      const filePath = joinPath(projectDir, `${tab}.md`);
      try {
        if (await exists(filePath)) {
          pages[tab] = await readTextFile(filePath);
        } else {
          pages[tab] = '';
        }
      } catch {
        pages[tab] = '';
      }
    }

    return {
      id: meta.id,
      userId: 'local-user',
      title: meta.title,
      subtitle: meta.subtitle || '',
      status: meta.status,
      content: '',
      pages,
      highlights: meta.highlights || [],
      published: false,
      shortId: null,
      slug: null,
      authorName: '',
      publishedTabs: [],
      publishedPages: {},
      publishedAt: null,
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt,
    };
  }

  /**
   * Build a lookup from project ID to folder name by reading all meta.json files.
   * This avoids brittle title-based folder lookups when projects get renamed.
   */
  async function buildIdToFolderMap(): Promise<Map<string, string>> {
    const folders = await getProjectFolders();
    const map = new Map<string, string>();
    for (const folder of folders) {
      const metaPath = joinPath(hermesRoot, folder, HERMES_DIR, META_FILE);
      const meta = await readJson<ProjectMeta>(metaPath);
      if (meta?.id) {
        map.set(meta.id, folder);
      }
    }
    return map;
  }

  async function getFolderForProject(projectId: string): Promise<string | null> {
    const map = await buildIdToFolderMap();
    return map.get(projectId) ?? null;
  }

  return {
    async fetchProjects(): Promise<WritingProject[]> {
      const folders = await getProjectFolders();
      const projects: WritingProject[] = [];
      for (const folder of folders) {
        const project = await readProjectFromFolder(folder);
        if (project) projects.push(project);
      }
      projects.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      return projects;
    },

    async fetchProject(projectId: string): Promise<WritingProject | null> {
      const folder = await getFolderForProject(projectId);
      if (!folder) return null;
      return readProjectFromFolder(folder);
    },

    async createProject(title: string, _userId: string): Promise<WritingProject> {
      const id = crypto.randomUUID();
      const folderName = sanitizeFolderName(title);
      const projectDir = joinPath(hermesRoot, folderName);
      const hermesDir = joinPath(projectDir, HERMES_DIR);

      await ensureDir(hermesDir);

      const timestamp = now();
      const meta: ProjectMeta = {
        id,
        title,
        subtitle: '',
        status: 'interview',
        highlights: [],
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await writeJson(joinPath(hermesDir, META_FILE), meta);

      for (const tab of TAB_NAMES) {
        await writeTextFile(joinPath(projectDir, `${tab}.md`), '');
      }

      return {
        id,
        userId: 'local-user',
        title,
        subtitle: '',
        status: 'interview',
        content: '',
        pages: Object.fromEntries(TAB_NAMES.map((t) => [t, ''])),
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
      const folder = await getFolderForProject(projectId);
      if (!folder) throw new Error('Project not found');

      const projectDir = joinPath(hermesRoot, folder);
      const metaPath = joinPath(projectDir, HERMES_DIR, META_FILE);
      const meta = await readJson<ProjectMeta>(metaPath);
      if (!meta) throw new Error('Project metadata not found');

      const timestamp = now();
      const updated: ProjectMeta = {
        ...meta,
        ...updates,
        updatedAt: timestamp,
      };
      await writeJson(metaPath, updated);

      // Rename folder if title changed
      if (updates.title && updates.title !== meta.title) {
        const newFolder = sanitizeFolderName(updates.title);
        if (newFolder !== folder) {
          const newDir = joinPath(hermesRoot, newFolder);
          if (!(await exists(newDir))) {
            // Tauri FS doesn't have rename, so we read all files, create new dir, write, delete old
            const project = await readProjectFromFolder(folder);
            if (project) {
              await ensureDir(joinPath(newDir, HERMES_DIR));
              await writeJson(joinPath(newDir, HERMES_DIR, META_FILE), updated);

              // Copy conversation
              const convPath = joinPath(projectDir, HERMES_DIR, CONVERSATION_FILE);
              const conv = await readJson<AssistantMessage[]>(convPath);
              if (conv) {
                await writeJson(joinPath(newDir, HERMES_DIR, CONVERSATION_FILE), conv);
              }

              // Copy md files
              for (const tab of TAB_NAMES) {
                const content = project.pages[tab] || '';
                await writeTextFile(joinPath(newDir, `${tab}.md`), content);
              }

              await remove(projectDir, { recursive: true });
            }
          }
        }
      }

      const resultProject = await readProjectFromFolder(
        updates.title ? sanitizeFolderName(updates.title) : folder,
      );
      if (!resultProject) throw new Error('Project not found after update');
      return resultProject;
    },

    async deleteProject(projectId: string): Promise<void> {
      const folder = await getFolderForProject(projectId);
      if (!folder) return;
      await remove(joinPath(hermesRoot, folder), { recursive: true });
    },

    async savePages(projectId: string, pages: Record<string, string>): Promise<void> {
      const folder = await getFolderForProject(projectId);
      if (!folder) return;

      const projectDir = joinPath(hermesRoot, folder);
      for (const [tab, content] of Object.entries(pages)) {
        await writeTextFile(joinPath(projectDir, `${tab}.md`), content);
      }

      // Update timestamp
      const metaPath = joinPath(projectDir, HERMES_DIR, META_FILE);
      const meta = await readJson<ProjectMeta>(metaPath);
      if (meta) {
        meta.updatedAt = now();
        await writeJson(metaPath, meta);
      }
    },

    async saveContent(projectId: string, content: string): Promise<void> {
      const folder = await getFolderForProject(projectId);
      if (!folder) return;

      // Legacy single content — write to coral.md
      const projectDir = joinPath(hermesRoot, folder);
      await writeTextFile(joinPath(projectDir, 'coral.md'), content);

      const metaPath = joinPath(projectDir, HERMES_DIR, META_FILE);
      const meta = await readJson<ProjectMeta>(metaPath);
      if (meta) {
        meta.updatedAt = now();
        await writeJson(metaPath, meta);
      }
    },

    async saveHighlights(projectId: string, highlights: Highlight[]): Promise<void> {
      const folder = await getFolderForProject(projectId);
      if (!folder) return;

      const metaPath = joinPath(hermesRoot, folder, HERMES_DIR, META_FILE);
      const meta = await readJson<ProjectMeta>(metaPath);
      if (meta) {
        meta.highlights = highlights;
        meta.updatedAt = now();
        await writeJson(metaPath, meta);
      }
    },

    async fetchConversation(projectId: string): Promise<AssistantMessage[]> {
      const folder = await getFolderForProject(projectId);
      if (!folder) return [];

      const convPath = joinPath(hermesRoot, folder, HERMES_DIR, CONVERSATION_FILE);
      return (await readJson<AssistantMessage[]>(convPath)) ?? [];
    },

    async saveConversation(projectId: string, messages: AssistantMessage[]): Promise<void> {
      const folder = await getFolderForProject(projectId);
      if (!folder) return;

      const hermesDir = joinPath(hermesRoot, folder, HERMES_DIR);
      await ensureDir(hermesDir);
      await writeJson(joinPath(hermesDir, CONVERSATION_FILE), messages);
    },
  };
}
