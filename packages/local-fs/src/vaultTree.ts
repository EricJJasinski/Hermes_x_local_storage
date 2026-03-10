import { readDir, readTextFile, exists } from './tauriFs';

const HERMES_DIR = '.hermes';
const META_FILE = 'meta.json';
const MAX_DEPTH = 5;

function joinPath(...parts: string[]): string {
  return parts.join('/');
}

export interface VaultTreeNode {
  name: string;
  path: string;
  relativePath?: string;
  isDirectory: boolean;
  isHermesProject?: boolean;
  isNote?: boolean;
  projectId?: string;
  children?: VaultTreeNode[];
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

async function isHermesProject(dirPath: string): Promise<{ projectId: string } | null> {
  const metaPath = joinPath(dirPath, HERMES_DIR, META_FILE);
  const meta = await readJson<{ id: string }>(metaPath);
  return meta?.id ? { projectId: meta.id } : null;
}

export async function readVaultTree(vaultPath: string, depth = 0, rootPath?: string): Promise<VaultTreeNode[]> {
  if (depth >= MAX_DEPTH) return [];
  const root = rootPath ?? vaultPath;

  let entries: Array<{ name: string; isDirectory: boolean }>;
  try {
    entries = await readDir(vaultPath);
  } catch {
    return [];
  }

  const nodes: VaultTreeNode[] = [];

  for (const entry of entries) {
    const name = entry.name;
    if (name.startsWith('.')) continue;

    const fullPath = joinPath(vaultPath, name);
    const relativePath = fullPath.slice(root.length + 1);
    const isDir = entry.isDirectory;

    if (isDir) {
      const hermesInfo = await isHermesProject(fullPath);
      const node: VaultTreeNode = {
        name,
        path: fullPath,
        relativePath,
        isDirectory: true,
        isHermesProject: !!hermesInfo,
        projectId: hermesInfo?.projectId,
        children: [],
      };

      if (!hermesInfo) {
        node.children = await readVaultTree(fullPath, depth + 1, root);
      }

      nodes.push(node);
    } else if (name.endsWith('.md')) {
      // Look up sidecar metadata to get projectId for .md files
      const hash = hashPathSimple(fullPath);
      const sidecarMetaPath = joinPath(root, '.hermes', 'notes', `${hash}.json`);
      const meta = await readJson<{ id: string }>(sidecarMetaPath);

      nodes.push({
        name,
        path: fullPath,
        relativePath,
        isDirectory: false,
        isNote: true,
        projectId: meta?.id,
      });
    }
  }

  return nodes.sort((a, b) => {
    if (a.isDirectory && !b.isDirectory) return -1;
    if (!a.isDirectory && b.isDirectory) return 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Simple path hash matching noteAdapter's hashPath.
 */
function hashPathSimple(filePath: string): string {
  let hash = 0;
  for (let i = 0; i < filePath.length; i++) {
    const char = filePath.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}
