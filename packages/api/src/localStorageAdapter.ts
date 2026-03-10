import type { DataSourceAdapter } from './dataSource';
import type { WritingProject, WritingStatus, AssistantMessage, Highlight } from './writing';

const PROJECTS_INDEX_KEY = 'hermes-projects';
const PROJECT_PREFIX = 'hermes-project-';
const CONVERSATION_PREFIX = 'hermes-conversation-';

function projectKey(id: string): string {
  return `${PROJECT_PREFIX}${id}`;
}

function conversationKey(id: string): string {
  return `${CONVERSATION_PREFIX}${id}`;
}

function now(): string {
  return new Date().toISOString();
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, data: unknown): void {
  localStorage.setItem(key, JSON.stringify(data));
}

function getProjectIndex(): string[] {
  return readJson<string[]>(PROJECTS_INDEX_KEY) ?? [];
}

function setProjectIndex(ids: string[]): void {
  writeJson(PROJECTS_INDEX_KEY, ids);
}

function makeEmptyProject(id: string, title: string, userId: string): WritingProject {
  const timestamp = now();
  return {
    id,
    userId,
    title,
    subtitle: '',
    status: 'interview' as WritingStatus,
    content: '',
    pages: {},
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
}

export function createLocalStorageAdapter(): DataSourceAdapter {
  return {
    async fetchProjects(): Promise<WritingProject[]> {
      const ids = getProjectIndex();
      const projects: WritingProject[] = [];
      for (const id of ids) {
        const project = readJson<WritingProject>(projectKey(id));
        if (project) projects.push(project);
      }
      // Sort by updatedAt descending
      projects.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      return projects;
    },

    async fetchProject(projectId: string): Promise<WritingProject | null> {
      return readJson<WritingProject>(projectKey(projectId));
    },

    async createProject(title: string, userId: string): Promise<WritingProject> {
      const id = crypto.randomUUID();
      const project = makeEmptyProject(id, title, userId);
      writeJson(projectKey(id), project);

      const ids = getProjectIndex();
      ids.unshift(id);
      setProjectIndex(ids);

      return project;
    },

    async updateProject(
      projectId: string,
      updates: Partial<{ title: string; subtitle: string; status: WritingStatus }>,
    ): Promise<WritingProject> {
      const project = readJson<WritingProject>(projectKey(projectId));
      if (!project) throw new Error('Project not found');

      const updated: WritingProject = {
        ...project,
        ...updates,
        updatedAt: now(),
      };
      writeJson(projectKey(projectId), updated);
      return updated;
    },

    async deleteProject(projectId: string): Promise<void> {
      localStorage.removeItem(projectKey(projectId));
      localStorage.removeItem(conversationKey(projectId));

      const ids = getProjectIndex().filter((id) => id !== projectId);
      setProjectIndex(ids);
    },

    async savePages(projectId: string, pages: Record<string, string>): Promise<void> {
      const project = readJson<WritingProject>(projectKey(projectId));
      if (!project) return;

      project.pages = pages;
      project.updatedAt = now();
      writeJson(projectKey(projectId), project);
    },

    async saveContent(projectId: string, content: string): Promise<void> {
      const project = readJson<WritingProject>(projectKey(projectId));
      if (!project) return;

      project.content = content;
      project.updatedAt = now();
      writeJson(projectKey(projectId), project);
    },

    async saveHighlights(projectId: string, highlights: Highlight[]): Promise<void> {
      const project = readJson<WritingProject>(projectKey(projectId));
      if (!project) return;

      project.highlights = highlights;
      project.updatedAt = now();
      writeJson(projectKey(projectId), project);
    },

    async fetchConversation(projectId: string): Promise<AssistantMessage[]> {
      return readJson<AssistantMessage[]>(conversationKey(projectId)) ?? [];
    },

    async saveConversation(projectId: string, messages: AssistantMessage[]): Promise<void> {
      writeJson(conversationKey(projectId), messages);
    },
  };
}
