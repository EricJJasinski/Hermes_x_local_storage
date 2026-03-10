# Hermes

An AI-guided writing tool that structures your thinking without doing the writing for you. Built on the Dignified Technology design philosophy — AI deepens the creative process rather than replacing it.

## How It Works

Hermes is a markdown writing environment with an AI assistant that reads your work and gives contextual feedback directly on the text.

- **Local-first native app** — Tauri desktop app stores your writing as plain `.md` files in a local vault folder
- **Obsidian-style file explorer** — collapsible folder tree with right-click context menu (new note, new folder, rename, delete)
- **Contextual AI assistant** streams responses via SSE, reading your document in real time
- **Inline highlights** (question, suggestion, edit, voice, weakness, evidence, wordiness, factcheck) placed directly on your text
- **Accept or dismiss** each highlight, or reply to start a conversation about it
- **Web mode** also available with Supabase cloud storage and auth

## Stack

**Native app**: Tauri 2 (Rust), macOS/Windows/Linux
**Frontend**: React 19, Vite 7, react-router-dom, CSS Modules
**Backend**: Express 5, Anthropic Claude, TypeScript
**Local storage**: Plain `.md` files on disk via `@hermes/local-fs`
**Cloud storage**: Supabase (PostgreSQL, Auth) — used in web mode
**CI**: GitHub Actions (typecheck, build, test, server deploy check, lint, staging deploy on PRs)

## Setup

Hermes runs in two modes. Pick whichever fits your workflow.

### Option A: Local desktop app (no account required)

Stores your writing as plain `.md` files on disk. Requires Rust/Tauri toolchain.

```bash
npm install

# Server (server/.env) — only the AI key is required for local mode
ANTHROPIC_API_KEY=...

# Run the native Tauri app (starts web + server automatically)
npm run native:dev
```

On first launch, Hermes prompts you to pick a vault folder. Your notes live there as `.md` files.

### Option B: Web app with Supabase cloud storage

Stores your writing in Supabase (PostgreSQL). Requires a Supabase project with the schema from `supabase/migrations/`.

```bash
npm install

# Web app (apps/web/.env.local)
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
VITE_CHAT_API_URL=http://localhost:3003

# Server (server/.env)
ANTHROPIC_API_KEY=...
SUPABASE_URL=...
SUPABASE_SERVICE_KEY=...
SUPABASE_ANON_KEY=...

# Run web + server (web on 5176, server on 3003)
npm run dev

# Or separately
npm run web:dev      # Frontend only
npm run server:dev   # Backend only
```

## Project Structure

```
apps/
  native/src-tauri/         # Tauri app (Rust commands for local filesystem)
  web/src/
    pages/
      FocusPage/            # Main writing workspace (sidebar + assistant + editor)
    components/
      MarkdownText/         # Markdown rendering
    contexts/
      AuthContext.jsx        # Auth state (session, signIn, signOut)
    hooks/                   # useAuth + data fetching
    styles/                  # Shared CSS primitives (form, dropdown)

packages/
  local-fs/             # Local filesystem adapter (vault config, tree, note management)
  api/                  # Shared API layer (Supabase + server endpoints)
  domain/               # Shared pure domain utils

server/src/
  index.ts              # Express entry point
  routes/assistant.ts   # Assistant chat endpoint (SSE streaming with highlights)
  lib/                  # Supabase client, logging (pino)
  middleware/auth.ts    # JWT verification
```

## How the Native App Works

The Tauri app wraps the same React frontend but swaps Supabase storage for local filesystem operations:

1. **Vault folder** — user picks a directory on disk; all notes live there as `.md` files
2. **Sidecar metadata** — a `.hermes/` folder inside the vault stores project IDs and conversation history
3. **File explorer sidebar** — reads the vault tree, renders collapsible folders, supports right-click file management (create, rename, delete)
4. **Rust commands** — `fs_read_text_file`, `fs_write_text_file`, `fs_read_dir`, `fs_mkdir`, `fs_remove`, `fs_rename` bypass Tauri's plugin scope system for unrestricted local file access

## Routes

```
/                       → Redirect to latest project
/projects/:projectId    → FocusPage (writing workspace)
/login                  → LoginPage
/signup                 → SignupPage
/reset-password         → Password reset
/auth/confirm           → Email confirmation
```

## Development

```bash
npm run lint            # ESLint across the monorepo
npm run web:build       # Production build check
```
