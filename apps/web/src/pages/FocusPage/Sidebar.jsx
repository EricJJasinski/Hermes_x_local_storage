import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { getDataSource } from '@hermes/api';
import { relativeTime } from '@hermes/domain';
import { IS_TAURI } from '../../lib/platform';
import styles from './Sidebar.module.css';

// --- Icons ---

function NoteIcon() {
  return (
    <svg className={styles.treeItemIcon} width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M4 2h6l4 4v8H4V2z" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 2v4h4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FolderIcon({ hermes }) {
  return (
    <svg className={hermes ? styles.treeItemIconHermes : styles.treeItemIcon} width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M2 4h4l2 2h6v6H2V4z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ChevronIcon({ expanded }) {
  return (
    <svg
      className={`${styles.chevron} ${expanded ? styles.chevronExpanded : ''}`}
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="currentColor"
    >
      <path d="M3 1.5 L7.5 5 L3 8.5 Z" />
    </svg>
  );
}

// --- Context Menu ---

function ContextMenu({ x, y, items, onClose }) {
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) onClose();
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  // Clamp position so menu stays within viewport
  const style = { top: y, left: x };

  return (
    <div ref={menuRef} className={styles.contextMenu} style={style}>
      {items.map((item) => (
        <button
          key={item.label}
          className={item.danger ? styles.contextMenuItemDanger : styles.contextMenuItem}
          onClick={() => { item.action(); onClose(); }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

// --- TreeItem ---

function TreeItem({
  node,
  projectId,
  onNavigate,
  onOpenFile,
  expandedPaths,
  onToggleExpand,
  onContextMenu,
  renamingPath,
  renameValue,
  onRenameChange,
  onRenameSubmit,
  onRenameCancel,
  depth = 0,
}) {
  const isClickable = node.isNote || node.isHermesProject;
  const isActive = node.projectId && node.projectId === projectId;
  const isRenaming = renamingPath === node.path;
  const isExpanded = expandedPaths.has(node.path);

  const handleClick = () => {
    if (isRenaming) return;
    if (node.isDirectory && !node.isHermesProject) {
      onToggleExpand(node.path);
      return;
    }
    if (!isClickable) return;
    if (node.projectId) {
      onNavigate(node.projectId);
    } else if (node.isNote && node.path) {
      onOpenFile(node.path);
    }
  };

  const handleChevronClick = (e) => {
    e.stopPropagation();
    onToggleExpand(node.path);
  };

  const handleContextMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onContextMenu(e.clientX, e.clientY, node);
  };

  if (node.isDirectory) {
    return (
      <li>
        <div
          className={`${styles.treeItem} ${isActive ? styles.treeItemActive : ''}`}
          onClick={node.isHermesProject ? handleClick : () => onToggleExpand(node.path)}
          onContextMenu={handleContextMenu}
          style={{ cursor: 'pointer' }}
          title={node.relativePath || node.path}
        >
          <div className={styles.chevronWrap} onClick={handleChevronClick}>
            <ChevronIcon expanded={isExpanded} />
          </div>
          <FolderIcon hermes={node.isHermesProject} />
          {isRenaming ? (
            <input
              className={styles.renameInput}
              value={renameValue}
              onChange={(e) => onRenameChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onRenameSubmit();
                if (e.key === 'Escape') onRenameCancel();
              }}
              onBlur={onRenameSubmit}
              autoFocus
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <span className={styles.treeItemLabel}>{node.name}</span>
          )}
        </div>
        {isExpanded && node.children && node.children.length > 0 && (
          <ul className={styles.treeChildren}>
            {node.children.map((child) => (
              <TreeItem
                key={child.path}
                node={child}
                projectId={projectId}
                onNavigate={onNavigate}
                onOpenFile={onOpenFile}
                expandedPaths={expandedPaths}
                onToggleExpand={onToggleExpand}
                onContextMenu={onContextMenu}
                renamingPath={renamingPath}
                renameValue={renameValue}
                onRenameChange={onRenameChange}
                onRenameSubmit={onRenameSubmit}
                onRenameCancel={onRenameCancel}
                depth={depth + 1}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  return (
    <li>
      <div
        className={`${styles.treeItem} ${isActive ? styles.treeItemActive : ''}`}
        onClick={isClickable ? handleClick : undefined}
        onContextMenu={handleContextMenu}
        style={isClickable ? { cursor: 'pointer' } : { cursor: 'default' }}
        title={node.relativePath || node.path}
      >
        <NoteIcon />
        {isRenaming ? (
          <input
            className={styles.renameInput}
            value={renameValue}
            onChange={(e) => onRenameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onRenameSubmit();
              if (e.key === 'Escape') onRenameCancel();
            }}
            onBlur={onRenameSubmit}
            autoFocus
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className={styles.treeItemLabel}>{node.name}</span>
        )}
      </div>
    </li>
  );
}

// --- Unique name helper ---

async function getUniqueName(parentPath, baseName, isDirectory) {
  const { exists } = await import('@hermes/local-fs');
  const ext = isDirectory ? '' : '.md';
  const stem = baseName.replace(/\.md$/, '');
  let candidate = `${parentPath}/${stem}${ext}`;
  if (!(await exists(candidate))) return candidate;
  for (let i = 1; i < 100; i++) {
    candidate = `${parentPath}/${stem} ${i}${ext}`;
    if (!(await exists(candidate))) return candidate;
  }
  return candidate;
}

// --- API Key Section ---

function ApiKeySection({ apiKey, onApiKeyChange, onSave, saved }) {
  const [editing, setEditing] = useState(!apiKey);

  if (saved) {
    return (
      <div className={styles.section}>
        <div className={styles.apiKeySaved}>API key saved</div>
      </div>
    );
  }

  if (!editing && apiKey) {
    return (
      <div className={styles.section}>
        <button
          className={styles.apiKeyToggle}
          onClick={() => setEditing(true)}
        >
          API Key: configured
        </button>
      </div>
    );
  }

  return (
    <div className={styles.section}>
      {!apiKey && <div className={styles.sectionTitle}>API Key</div>}
      <div className={styles.apiKeyRow}>
        <input
          className={styles.apiKeyInput}
          type="password"
          placeholder="sk-ant-..."
          value={apiKey}
          onChange={(e) => onApiKeyChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') onSave(); }}
          autoFocus={!!apiKey}
        />
        <button className={styles.newNoteBtn} onClick={onSave} style={{ width: 'auto' }}>
          Save
        </button>
      </div>
      {!apiKey && (
        <div className={styles.apiKeyHint}>
          Enter your Anthropic API key to use the AI assistant.
        </div>
      )}
    </div>
  );
}

// --- TauriSidebar ---

function TauriSidebar({ open, onToggle, projectId }) {
  const navigate = useNavigate();
  const [vaultPath, setVaultPath] = useState(null);
  const [tree, setTree] = useState([]);
  const [recentProjects, setRecentProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Collapsible folders
  const [expandedPaths, setExpandedPaths] = useState(new Set());

  // Context menu
  const [contextMenu, setContextMenu] = useState(null);

  // Inline rename
  const [renamingPath, setRenamingPath] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  // API key
  const [apiKey, setApiKeyState] = useState('');
  const [apiKeyLoaded, setApiKeyLoaded] = useState(false);
  const [apiKeySaved, setApiKeySaved] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { getApiKey } = await import('@hermes/local-fs');
        const key = await getApiKey();
        if (key) setApiKeyState(key);
        setApiKeyLoaded(true);
      } catch {
        setApiKeyLoaded(true);
      }
    })();
  }, []);

  const handleSaveApiKey = useCallback(async () => {
    try {
      const { setApiKey: storeApiKey } = await import('@hermes/local-fs');
      await storeApiKey(apiKey.trim());
      // Update platform config so the header is sent immediately
      const { initPlatform, getPlatform } = await import('@hermes/api');
      const current = getPlatform();
      initPlatform({ ...current, anthropicKey: apiKey.trim() });
      setApiKeySaved(true);
      setTimeout(() => setApiKeySaved(false), 2000);
    } catch (err) {
      console.warn('Failed to save API key:', err);
    }
  }, [apiKey]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { getVaultPath, readVaultTree } = await import('@hermes/local-fs');
      const path = await getVaultPath();
      if (!path) {
        setVaultPath(null);
        setTree([]);
        setRecentProjects([]);
        setLoading(false);
        return;
      }
      setVaultPath(path);

      const adapter = getDataSource();
      if (adapter) {
        const [treeData, projects] = await Promise.all([
          readVaultTree(path),
          adapter.fetchProjects(),
        ]);
        setTree(treeData);
        setRecentProjects(projects.slice(0, 5));
      } else {
        setTree([]);
        setRecentProjects([]);
      }
    } catch (err) {
      console.warn('Sidebar load error:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) loadData();
  }, [open, loadData]);

  const handleChangeVault = async () => {
    try {
      const { pickVaultFolder } = await import('@hermes/local-fs');
      const newPath = await pickVaultFolder();
      if (newPath) {
        // Clear cached content so old vault data doesn't leak into the new vault
        Object.keys(localStorage).forEach((key) => {
          if (key.startsWith('hermes-focus-pages-')) localStorage.removeItem(key);
        });
        // Full reload to re-initialize the adapter with the new vault path
        window.location.href = '/';
      }
    } catch (err) {
      console.warn('Failed to change vault:', err);
    }
  };

  const handleNavigate = useCallback((id) => navigate(`/projects/${id}`), [navigate]);

  const handleOpenFile = useCallback(async (filePath) => {
    if (!vaultPath) return;
    try {
      const { ensureNoteRegistered } = await import('@hermes/local-fs');
      const id = await ensureNoteRegistered(vaultPath, filePath);
      navigate(`/projects/${id}`);
    } catch (err) {
      console.warn('Failed to open file:', err);
    }
  }, [vaultPath, navigate]);

  const handleNewNote = useCallback(async (parentPath) => {
    const targetDir = parentPath || vaultPath;
    if (!targetDir) return;
    try {
      const { writeTextFile } = await import('@hermes/local-fs');
      const filePath = await getUniqueName(targetDir, 'Untitled', false);
      await writeTextFile(filePath, '');
      // Expand parent so the new file is visible
      if (parentPath) {
        setExpandedPaths((prev) => new Set(prev).add(parentPath));
      }
      await loadData();
      // Enter rename mode for the new file
      setRenamingPath(filePath);
      setRenameValue(filePath.split('/').pop().replace(/\.md$/, ''));
    } catch (err) {
      console.warn('Failed to create note:', err);
    }
  }, [vaultPath, loadData]);

  const handleNewFolder = useCallback(async (parentPath) => {
    const targetDir = parentPath || vaultPath;
    if (!targetDir) return;
    try {
      const { mkdir } = await import('@hermes/local-fs');
      const dirPath = await getUniqueName(targetDir, 'New Folder', true);
      await mkdir(dirPath, { recursive: false });
      // Expand parent so the new folder is visible
      if (parentPath) {
        setExpandedPaths((prev) => new Set(prev).add(parentPath));
      }
      await loadData();
      // Enter rename mode for the new folder
      setRenamingPath(dirPath);
      setRenameValue(dirPath.split('/').pop());
    } catch (err) {
      console.warn('Failed to create folder:', err);
    }
  }, [vaultPath, loadData]);

  const handleDelete = useCallback(async (node) => {
    const label = node.isDirectory ? 'folder' : 'file';
    const confirmed = window.confirm(`Delete ${label} "${node.name}"? This cannot be undone.`);
    if (!confirmed) return;
    try {
      const { remove } = await import('@hermes/local-fs');
      await remove(node.path, { recursive: node.isDirectory });
      // If deleting the active project, navigate away
      if (node.projectId && node.projectId === projectId) {
        navigate('/');
      }
      await loadData();
    } catch (err) {
      console.warn('Failed to delete:', err);
    }
  }, [projectId, navigate, loadData]);

  const handleRenameSubmit = useCallback(async () => {
    if (!renamingPath || !renameValue.trim()) {
      setRenamingPath(null);
      return;
    }
    const parentDir = renamingPath.substring(0, renamingPath.lastIndexOf('/'));
    const oldName = renamingPath.split('/').pop();
    const isDir = !oldName.includes('.') || tree.some((n) => findNode(n, renamingPath)?.isDirectory);
    let newName = renameValue.trim();
    // Auto-append .md for files
    if (!isDir && !newName.endsWith('.md')) {
      newName += '.md';
    }
    const newPath = `${parentDir}/${newName}`;
    if (newPath === renamingPath) {
      setRenamingPath(null);
      return;
    }
    try {
      const { rename } = await import('@hermes/local-fs');
      await rename(renamingPath, newPath);
      setRenamingPath(null);
      await loadData();
    } catch (err) {
      console.warn('Failed to rename:', err);
      setRenamingPath(null);
    }
  }, [renamingPath, renameValue, tree, loadData]);

  const handleRenameCancel = useCallback(() => {
    setRenamingPath(null);
  }, []);

  const toggleExpand = useCallback((path) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const handleContextMenu = useCallback((x, y, node) => {
    const items = [];
    if (node.isDirectory) {
      items.push({ label: 'New Note', action: () => handleNewNote(node.path) });
      items.push({ label: 'New Folder', action: () => handleNewFolder(node.path) });
      items.push({
        label: 'Rename',
        action: () => {
          setRenamingPath(node.path);
          setRenameValue(node.name);
        },
      });
      items.push({
        label: 'Delete',
        danger: true,
        action: () => handleDelete(node),
      });
    } else {
      items.push({
        label: 'Rename',
        action: () => {
          setRenamingPath(node.path);
          setRenameValue(node.name.replace(/\.md$/, ''));
        },
      });
      items.push({
        label: 'Delete',
        danger: true,
        action: () => handleDelete(node),
      });
    }
    setContextMenu({ x, y, items });
  }, [handleNewNote, handleNewFolder, handleDelete]);

  const handleEmptyContextMenu = useCallback((e) => {
    // Only trigger if clicking on the tree container itself, not a tree item
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: 'New Note', action: () => handleNewNote(null) },
        { label: 'New Folder', action: () => handleNewFolder(null) },
      ],
    });
  }, [handleNewNote, handleNewFolder]);

  const vaultName = vaultPath ? vaultPath.split(/[/\\]/).filter(Boolean).pop() || 'Vault' : '';

  return (
    <SidebarShell open={open} onToggle={onToggle}>
      <div className={styles.vaultHeader}>
        {loading ? (
          <div className={styles.loading}>Loading...</div>
        ) : error ? (
          <div className={styles.loading}>Error: {error}</div>
        ) : vaultPath ? (
          <>
            <div className={styles.vaultPath} title={vaultPath}>
              <svg className={styles.vaultPathIcon} width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M2 4h4l2 2h6v6H2V4z" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className={styles.vaultPathName}>{vaultName}</span>
            </div>
            <div className={styles.headerActions}>
              <button className={styles.newNoteBtn} onClick={() => handleNewNote(null)}>
                + New Note
              </button>
              <button className={styles.changeBtn} onClick={handleChangeVault}>
                Change folder...
              </button>
            </div>
          </>
        ) : (
          <div className={styles.noVault}>
            <div className={styles.loading}>No vault selected</div>
            <button className={styles.changeBtn} onClick={handleChangeVault}>
              Select folder...
            </button>
          </div>
        )}
      </div>

      {!loading && apiKeyLoaded && (
        <ApiKeySection
          apiKey={apiKey}
          onApiKeyChange={setApiKeyState}
          onSave={handleSaveApiKey}
          saved={apiKeySaved}
        />
      )}

      {!loading && !error && vaultPath && (
        <>
          <div className={styles.section}>
            <div className={styles.sectionTitle}>Vault</div>
            <div
              className={styles.treeContainer}
              onContextMenu={handleEmptyContextMenu}
            >
              <ul className={styles.tree}>
                {tree.map((node) => (
                  <TreeItem
                    key={node.path}
                    node={node}
                    projectId={projectId}
                    onNavigate={handleNavigate}
                    onOpenFile={handleOpenFile}
                    expandedPaths={expandedPaths}
                    onToggleExpand={toggleExpand}
                    onContextMenu={handleContextMenu}
                    renamingPath={renamingPath}
                    renameValue={renameValue}
                    onRenameChange={setRenameValue}
                    onRenameSubmit={handleRenameSubmit}
                    onRenameCancel={handleRenameCancel}
                  />
                ))}
              </ul>
            </div>
          </div>

          {recentProjects.length > 0 && (
            <div className={styles.section}>
              <div className={styles.sectionTitle}>Recent</div>
              <ul className={styles.recentList}>
                {recentProjects.map((p) => {
                  const isActive = p.id === projectId;
                  return (
                    <li key={p.id}>
                      <button
                        className={`${styles.recentItem} ${isActive ? styles.recentItemActive : ''}`}
                        onClick={() => handleNavigate(p.id)}
                      >
                        <span className={styles.recentItemTitle}>{p.title || 'Untitled'}</span>
                        <span className={styles.recentItemTime}>Updated {relativeTime(p.updatedAt)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
    </SidebarShell>
  );
}

// Helper to find a node in the tree by path
function findNode(node, path) {
  if (node.path === path) return node;
  if (node.children) {
    for (const child of node.children) {
      const found = findNode(child, path);
      if (found) return found;
    }
  }
  return null;
}

function WebSidebar({ open, onToggle, projectId }) {
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const adapter = getDataSource();
      if (adapter) {
        const list = await adapter.fetchProjects();
        setProjects(list);
      }
    } catch (err) {
      console.warn('Sidebar load error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) loadData();
  }, [open, loadData]);

  const handleNavigate = useCallback((id) => navigate(`/projects/${id}`), [navigate]);

  const handleNewNote = useCallback(async () => {
    const adapter = getDataSource();
    if (!adapter) return;
    try {
      const project = await adapter.createProject('Untitled', 'local-user');
      navigate(`/projects/${project.id}`);
      loadData();
    } catch (err) {
      console.warn('Failed to create note:', err);
    }
  }, [navigate, loadData]);

  return (
    <SidebarShell open={open} onToggle={onToggle}>
      <div className={styles.vaultHeader}>
        <div className={styles.vaultPath}>
          <span className={styles.vaultPathName}>Notes</span>
        </div>
        <button className={styles.newNoteBtn} onClick={handleNewNote}>
          + New Note
        </button>
      </div>

      {!loading && (
        <div className={styles.section}>
          <div className={styles.sectionTitle}>All Notes</div>
          {projects.length === 0 ? (
            <div className={styles.loading}>No notes yet</div>
          ) : (
            <ul className={styles.recentList}>
              {projects.map((p) => {
                const isActive = p.id === projectId;
                return (
                  <li key={p.id}>
                    <button
                      className={`${styles.recentItem} ${isActive ? styles.recentItemActive : ''}`}
                      onClick={() => handleNavigate(p.id)}
                    >
                      <span className={styles.recentItemTitle}>{p.title || 'Untitled'}</span>
                      <span className={styles.recentItemTime}>Updated {relativeTime(p.updatedAt)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </SidebarShell>
  );
}

function SidebarShell({ open, onToggle, children }) {
  return (
    <div
      className={`${styles.sidebar} ${open ? styles.sidebarExpanded : styles.sidebarCollapsed}`}
    >
      <button
        className={styles.toggleBtn}
        onClick={onToggle}
        aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>

      {open && (
        <div className={styles.content}>
          {children}
        </div>
      )}
    </div>
  );
}

export default function Sidebar({ open, onToggle, projectId }) {
  if (IS_TAURI) {
    return <TauriSidebar open={open} onToggle={onToggle} projectId={projectId} />;
  }
  return <WebSidebar open={open} onToggle={onToggle} projectId={projectId} />;
}
