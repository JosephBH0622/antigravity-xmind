/**
 * @fileoverview Cross-platform shared state & file discovery store for MCP Server and Sidecar UI.
 *
 * v2.0.1 Bug Fixes:
 * - Separates `mcp_revision` (incremented only by MCP tool actions) from per-conversation UI selections
 *   so manual file clicks inside Conversation B never hijack Conversation A's open Side Pane.
 * - Exposes on-disk `mtimeMs` checks so external edits (e.g. Xmind Desktop or scripts) auto-refresh live.
 * - Prevents symlink cycles (`dev:ino` tracking) and alphabetical subfolder starvation in `scanDirForXmind`.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, parse as parsePath, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { samePathAlias } from './files.mjs';
import { atomicWriteFileSync, expandUserPath } from './xmind_codec.mjs';

export const PLUGIN_ROOT = resolvePath(dirname(fileURLToPath(import.meta.url)), '..');

const MACOS_BUNDLE_SUFFIX_RE = /\.(?:app|photoslibrary|photolibrary|tvlibrary|musiclibrary|framework|bundle|kext|dSYM)$/i;
const HOME_SKIP_DIRS = new Set(['Library', 'Applications', 'Pictures', 'Music', 'Movies', 'Public', 'Trash']);
const ROOT_SKIP_DIRS = new Set([
  'System', 'Library', 'Applications', 'Volumes', 'cores', 'dev', 'proc', 'sys', 'private', 'usr', 'bin', 'sbin', 'etc', 'var',
]);

export function isUnsafeDefaultScanDir(dirPath) {
  if (!dirPath) return true;
  const resolved = resolvePath(expandUserPath(dirPath));
  if (parsePath(resolved).root === resolved) return true;
  return samePathAlias(resolved, PLUGIN_ROOT);
}

export function resolveDefaultOutputDir(env = process.env) {
  if (env?.XMIND_MCP_DEFAULT_OUTPUT_DIR && !String(env.XMIND_MCP_DEFAULT_OUTPUT_DIR).includes('${')) {
    return resolvePath(String(env.XMIND_MCP_DEFAULT_OUTPUT_DIR).trim());
  }
  const baseHome = env?.HOME && !String(env.HOME).includes('${') ? resolvePath(String(env.HOME).trim()) : homedir();
  return join(baseHome, 'Documents', 'XmindOutput');
}

export function resolvePluginDataDir(explicitDir = '', env = process.env) {
  for (const candidate of [explicitDir, env?.XMIND_PLUGIN_DATA, env?.PLUGIN_DATA]) {
    if (candidate && !String(candidate).includes('${')) {
      return resolvePath(String(candidate).trim());
    }
  }
  let appData = env?.ANTIGRAVITY_SIDECAR_APP_DATA_DIR || env?.ANTIGRAVITY_APP_DATA_DIR || '';
  if (!appData && env?.ANTIGRAVITY_EXECUTABLE_DATA_DIR) {
    const execDir = String(env.ANTIGRAVITY_EXECUTABLE_DATA_DIR).trim();
    const splitIdx = execDir.search(/[\\/]sidecar_data(?:[\\/]|$)/i);
    appData = splitIdx > 0 ? execDir.slice(0, splitIdx) : execDir;
  }
  if (!appData) {
    const geminiBase = String(env?.ANTIGRAVITY_GEMINI_DIR || '').trim() || join(homedir(), '.gemini');
    appData = join(geminiBase, 'antigravity');
  }
  return join(appData, 'plugin_data', 'xmind');
}

export function uriToPath(u) {
  if (!u || typeof u !== 'string') return null;
  if (u.startsWith('file://')) {
    try {
      return fileURLToPath(u);
    } catch {
      const decoded = decodeURIComponent(u.replace(/^file:\/\//, ''));
      return decoded.replace(/^\/([A-Za-z]:[\\/])/, '$1');
    }
  }
  const expanded = expandUserPath(u);
  return isAbsolute(expanded) ? expanded : null;
}

export function getFileMtimeMs(filePath) {
  try {
    if (filePath && existsSync(filePath)) {
      return Math.trunc(statSync(filePath).mtimeMs);
    }
  } catch {}
  return 0;
}

export function scanDirForXmind(dirPath, { maxDepth = 5, limit = 30, pattern = '', errors = [], skipped = [] } = {}) {
  const candidates = [];
  const visitedDirs = new Set();
  const patLower = String(pattern || '').trim().normalize('NFC').toLowerCase();
  const scanCap = Math.max(300, limit * 10);
  const homeDir = homedir();
  const envHome = process.env.HOME ? resolvePath(process.env.HOME) : homeDir;

  function walk(cur, depth) {
    if (candidates.length >= scanCap || depth > maxDepth) return;
    try {
      const stDir = statSync(cur);
      const dirKey = `${stDir.dev}:${stDir.ino}`;
      if (visitedDirs.has(dirKey)) return;
      visitedDirs.add(dirKey);
    } catch (err) {
      errors.push({ file_path: cur, message: err.message });
      return;
    }

    let entries;
    try {
      entries = readdirSync(cur, { withFileTypes: true });
    } catch (err) {
      errors.push({ file_path: cur, message: err.message });
      return;
    }

    const isRootDir = parsePath(cur).root === cur;
    const isHomeDir = !isRootDir && (
      samePathAlias(cur, homeDir) ||
      (envHome && samePathAlias(cur, envHome)) ||
      /(?:^|[\\/])Users[\\/][^\\/]+$/.test(cur)
    );

    for (const ent of entries) {
      if (ent.name.startsWith('.') || ent.name === 'node_modules' || ent.name === '__pycache__') continue;
      if (MACOS_BUNDLE_SUFFIX_RE.test(ent.name)) continue;
      if (isHomeDir && HOME_SKIP_DIRS.has(ent.name)) continue;
      if (isRootDir && ROOT_SKIP_DIRS.has(ent.name)) continue;
      const full = join(cur, ent.name);
      let st;
      try {
        st = statSync(full);
      } catch (err) {
        errors.push({ file_path: full, message: err.message });
        continue;
      }
      const nameNfc = ent.name.normalize('NFC');
      if (st.isFile() && nameNfc.toLowerCase().endsWith('.xmind')) {
        if (patLower && !nameNfc.toLowerCase().includes(patLower)) continue;
        candidates.push({ path: full, name: ent.name, size: st.size, mtimeMs: st.mtimeMs });
      } else if (st.isDirectory()) {
        if (depth < maxDepth) walk(full, depth + 1);
        else skipped.push(full);
      }
      if (candidates.length >= scanCap) break;
    }
  }

  walk(dirPath, 0);
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs || a.path.localeCompare(b.path));
  return candidates.slice(0, limit);
}

export class SharedViewerState {
  constructor({ dataDir = '', defaultOutputDir = '' } = {}) {
    this.dataDir = resolvePluginDataDir(dataDir);
    this.defaultOutputDir = defaultOutputDir ? resolvePath(defaultOutputDir) : resolveDefaultOutputDir();
    this.stateFile = join(this.dataDir, 'viewer_state.json');
  }

  loadRaw() {
    try {
      if (existsSync(this.stateFile)) {
        const parsed = JSON.parse(readFileSync(this.stateFile, 'utf8').replace(/^\uFEFF/, ''));
        if (parsed && typeof parsed === 'object') {
          if (!Number.isInteger(parsed.mcp_revision)) {
            parsed.mcp_revision = Number.isInteger(parsed.revision) ? parsed.revision : 0;
          }
          return parsed;
        }
      }
    } catch {}
    return {
      revision: 0,
      mcp_revision: 0,
      last_opened: null,
      active_sheet: 0,
      ui_lang: null,
      recent: [],
      per_conversation: {},
    };
  }

  saveRaw(next, { required = false } = {}) {
    try {
      atomicWriteFileSync(this.stateFile, JSON.stringify(next, null, 2), 'utf8');
    } catch (cause) {
      // History is best effort. An explicit preference write must report failure.
      if (required) {
        throw Object.assign(new Error('Could not save viewer_state.json. Check the plugin data directory.', { cause }),
          { code: 'PREFERENCE_WRITE_FAILED' });
      }
    }
  }

  setUiLanguage(lang) {
    if (lang !== 'en' && lang !== 'zh') throw new Error('Expected lang to be en or zh.');
    const cur = this.loadRaw();
    cur.ui_lang = lang;
    this.saveRaw(cur, { required: true });
  }

  /**
   * Called by MCP tools (`lib/mcp_tools.mjs`) — increments `mcp_revision` to broadcast a new AI-touched file.
   */
  recordFile(filePath, { activeSheet } = {}) {
    if (!filePath) return this.loadRaw();
    const resolved = resolvePath(String(filePath));
    if (extname(resolved).toLowerCase() !== '.xmind') return this.loadRaw();
    const cur = this.loadRaw();
    const nextMcpRev = (Number.isInteger(cur.mcp_revision) ? cur.mcp_revision : 0) + 1;
    const nextRev = (Number.isInteger(cur.revision) ? cur.revision : 0) + 1;
    const recent = [resolved, ...(Array.isArray(cur.recent) ? cur.recent : []).filter((p) => !samePathAlias(p, resolved))].slice(0, 30);
    const next = {
      ...cur,
      revision: nextRev,
      mcp_revision: nextMcpRev,
      mcp_updated_at: Date.now(),
      updated_at: Date.now(),
      last_opened: resolved,
      active_sheet: activeSheet ?? (samePathAlias(cur.last_opened, resolved) ? cur.active_sheet : undefined),
      recent,
    };
    this.saveRaw(next);
    return next;
  }

  /**
   * Called by Sidecar UI (`/api/load`, `/api/save`, `/api/state`) — scopes selection to `conversationId`
   * without incrementing `mcp_revision`, preventing cross-conversation tab hijacking.
   */
  recordUiSelection(filePath, { activeSheet = 0, conversationId = '' } = {}) {
    if (!filePath) return this.loadRaw();
    const resolved = resolvePath(String(filePath));
    if (extname(resolved).toLowerCase() !== '.xmind') return this.loadRaw();
    const cur = this.loadRaw();
    const mcpRev = Number.isInteger(cur.mcp_revision) ? cur.mcp_revision : 0;
    const recent = [resolved, ...(Array.isArray(cur.recent) ? cur.recent : []).filter((p) => !samePathAlias(p, resolved))].slice(0, 30);
    const perConv = cur.per_conversation && typeof cur.per_conversation === 'object' ? { ...cur.per_conversation } : {};
    if (conversationId) {
      perConv[conversationId] = {
        file_path: resolved,
        active_sheet: activeSheet,
        updated_at: Date.now(),
        seen_mcp_revision: mcpRev,
      };
    }
    const next = {
      ...cur,
      last_opened: conversationId ? cur.last_opened || resolved : resolved,
      ...(!conversationId ? { active_sheet: activeSheet } : {}),
      recent,
      per_conversation: perConv,
    };
    this.saveRaw(next);
    return next;
  }

  collectFiles(workspacePaths = []) {
    const raw = this.loadRaw();
    const recentEntries = [];
    for (const p of Array.isArray(raw.recent) ? raw.recent : []) {
      if (typeof p === 'string' && existsSync(p)) {
        try {
          const st = statSync(p);
          if (st.isFile()) {
            recentEntries.push({ path: p, name: basename(p), size: st.size, mtimeMs: st.mtimeMs });
          }
        } catch {}
      }
    }

    const discovered = [];
    const seenDirs = new Set();
    for (const d of [...workspacePaths, this.defaultOutputDir]) {
      if (!d) continue;
      let rd;
      try { rd = resolvePath(d); } catch { continue; }
      if (isUnsafeDefaultScanDir(rd)) continue;
      if (seenDirs.has(rd) || !existsSync(rd)) continue;
      seenDirs.add(rd);
      for (const item of scanDirForXmind(rd, { maxDepth: 5, limit: 30 })) {
        discovered.push(item);
      }
    }

    return { raw, recentEntries, discovered };
  }

  resolveTargetFile({ explicitFile = null, conversationId = '', workspacePaths = [] } = {}) {
    if (explicitFile) {
      const resolved = resolvePath(expandUserPath(explicitFile));
      if (extname(resolved).toLowerCase() === '.xmind' && existsSync(resolved)) return resolved;
    }
    const { raw, recentEntries, discovered } = this.collectFiles(workspacePaths);
    const mcpRev = Number.isInteger(raw.mcp_revision) ? raw.mcp_revision : 0;
    const convEntry = conversationId && raw.per_conversation ? raw.per_conversation[conversationId] : null;

    // If this conversation already has an open file and NO new MCP tool action happened since it saw mcpRev, keep its file!
    if (convEntry?.file_path && existsSync(convEntry.file_path)) {
      const seenRev = Number.isInteger(convEntry.seen_mcp_revision) ? convEntry.seen_mcp_revision : -1;
      if (seenRev >= mcpRev) {
        return convEntry.file_path;
      }
    }

    if (typeof raw.last_opened === 'string' && existsSync(raw.last_opened)) {
      return raw.last_opened;
    }
    if (convEntry?.file_path && existsSync(convEntry.file_path)) {
      return convEntry.file_path;
    }
    if (discovered.length > 0) return discovered[0].path;
    if (recentEntries.length > 0) return recentEntries[0].path;
    return null;
  }
}
