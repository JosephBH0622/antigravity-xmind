/**
 * @fileoverview Antigravity Xmind Viewer Sidecar Backend (v2.0.1).
 * Shares `lib/` core codec and per-conversation state store with `bin/mcp_server.mjs`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SidecarApp } from 'sidecar_sdk';

import { exportSheetsToXlsxBuffer } from '../../lib/converters.mjs';
import { getFileMtimeMs, SharedViewerState, uriToPath } from '../../lib/state_store.mjs';
import {
  atomicWriteFileSync,
  expandUserPath,
  getXmindRasterThumbnails,
  readXmindFile,
  stripInternalTopicMeta,
  writeXmindFile,
} from '../../lib/xmind_codec.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const UI_HTML_PATH = join(__dirname, 'ui.html');
const WIN_RESERVED_NAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

function sanitizeFilename(title, fallback = 'MindMap') {
  let clean = String(title || fallback)
    .trim()
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/[. ]+$/g, '')
    .slice(0, 96);
  if (!clean) clean = fallback;
  if (WIN_RESERVED_NAMES.test(clean)) clean = `_${clean}`;
  return clean;
}

const store = new SharedViewerState();

function buildFullPayload({ targetFile = null, workspacePaths = [], conversationId = '' } = {}) {
  const { raw, recentEntries, discovered } = store.collectFiles(workspacePaths);
  const mcpRev = Number.isInteger(raw.mcp_revision) ? raw.mcp_revision : 0;
  const chosen = store.resolveTargetFile({
    explicitFile: targetFile,
    conversationId,
    workspacePaths,
  });

  if (!chosen || !existsSync(chosen)) {
    return {
      status: 'success',
      mode: 'welcome',
      revision: mcpRev,
      file_mtime: 0,
      ui_lang: raw.ui_lang || null,
      default_output_dir: store.defaultOutputDir,
      recent_files: recentEntries,
      discovered_files: discovered,
      sheets: [],
    };
  }

  const { sheets, stats } = readXmindFile(chosen);
  const convEntry = conversationId && raw.per_conversation ? raw.per_conversation[conversationId] : null;
  const rawSheet = convEntry?.file_path === chosen ? convEntry.active_sheet : raw.active_sheet;
  const activeSheet = Math.max(0, Math.min(Number(rawSheet) || 0, sheets.length - 1));

  // Record that this conversation has now bound to `chosen` at `mcpRev`
  if (conversationId) {
    store.recordUiSelection(chosen, { activeSheet, conversationId });
  }

  return {
    status: 'success',
    mode: 'map',
    revision: mcpRev,
    file_mtime: getFileMtimeMs(chosen),
    ui_lang: raw.ui_lang || null,
    file_path: chosen,
    filename: basename(chosen),
    default_output_dir: store.defaultOutputDir,
    active_sheet: activeSheet,
    sheets: sheets.map((s) => ({
      id: s.id,
      title: s.title,
      rootTopic: stripInternalTopicMeta(s.rootTopic),
      ...(s.theme ? { theme: s.theme } : {}),
      ...(s.relationships?.length ? { relationships: s.relationships } : {}),
    })),
    thumbnails: getXmindRasterThumbnails(chosen),
    stats,
    recent_files: recentEntries,
    discovered_files: discovered,
  };
}

const app = new SidecarApp();

app.page('/', () => readFileSync(UI_HTML_PATH, 'utf8'));
app.page('/ui.html', () => readFileSync(UI_HTML_PATH, 'utf8'));

app.api('/api/poll', (data) => {
  const raw = store.loadRaw();
  const mcpRev = Number.isInteger(raw.mcp_revision) ? raw.mcp_revision : 0;
  const clientRev = Number(data.rev);
  const clientFile = typeof data.file === 'string' ? data.file : '';
  const clientMtime = Number(data.mtime) || 0;
  const diskMtime = clientFile ? getFileMtimeMs(clientFile) : 0;

  const revUnchanged = Number.isInteger(clientRev) && clientRev === mcpRev;
  const fileUnchanged = !clientFile || !clientMtime || (diskMtime > 0 && diskMtime === clientMtime);

  return {
    unchanged: revUnchanged && fileUnchanged,
    revision: mcpRev,
    file_mtime: diskMtime,
    file_changed_on_disk: !fileUnchanged,
    ui_lang: raw.ui_lang || null,
    last_opened: raw.last_opened || null,
    filename: raw.last_opened ? basename(raw.last_opened) : null,
  };
}, 'GET');

app.api('/api/lang', (data) => {
  const lang = data?.lang === 'en' ? 'en' : 'zh';
  store.setUiLanguage(lang);
  return { status: 'success', ui_lang: lang };
}, 'POST');

app.api('/api/state', (data) => {
  const wsUris = Array.isArray(data.workspaceUris) ? data.workspaceUris : [];
  const wsPaths = wsUris.map(uriToPath).filter(Boolean);
  const convId = typeof data.conversationId === 'string' ? data.conversationId : '';
  const rawFile = typeof data.file === 'string' && data.file.trim() ? expandUserPath(data.file.trim()) : null;
  const explicitFile = rawFile && extname(rawFile).toLowerCase() === '.xmind' ? resolvePath(rawFile) : null;
  if (explicitFile && existsSync(explicitFile)) {
    store.recordUiSelection(explicitFile, { activeSheet: 0, conversationId: convId });
  }
  return buildFullPayload({ targetFile: explicitFile, workspacePaths: wsPaths, conversationId: convId });
}, 'POST');

app.api('/api/load', (data) => {
  const filePath = expandUserPath(String(data.file_path || '').trim());
  if (!filePath) throw new Error('File path is required.');
  const resolved = resolvePath(filePath);
  if (extname(resolved).toLowerCase() !== '.xmind') {
    throw new Error('Only .xmind files can be opened in Xmind Viewer.');
  }
  if (!existsSync(resolved)) throw new Error(`File not found: ${resolved}`);
  const convId = typeof data.conversationId === 'string' ? data.conversationId : '';
  const wsPaths = (Array.isArray(data.workspaceUris) ? data.workspaceUris : []).map(uriToPath).filter(Boolean);
  store.recordUiSelection(resolved, { activeSheet: 0, conversationId: convId });
  return buildFullPayload({ targetFile: resolved, workspacePaths: wsPaths, conversationId: convId });
}, 'POST');

app.api('/api/save', (data) => {
  let rawPath = expandUserPath(String(data.file_path || '').trim());
  const uiSheets = Array.isArray(data.sheets) ? data.sheets : JSON.parse(data.sheets_json || '[]');
  const convId = typeof data.conversationId === 'string' ? data.conversationId : '';
  const wsPaths = (Array.isArray(data.workspaceUris) ? data.workspaceUris : []).map(uriToPath).filter(Boolean);

  if (!rawPath) {
    const baseDir = wsPaths[0] || store.defaultOutputDir;
    const safeTitle = sanitizeFilename(uiSheets?.[0]?.rootTopic?.title, 'MindMap');
    rawPath = join(baseDir, `${safeTitle}.xmind`);
  } else if (!isAbsolute(rawPath)) {
    const baseDir = wsPaths[0] || store.defaultOutputDir;
    rawPath = join(baseDir, rawPath);
  }
  if (extname(rawPath).toLowerCase() !== '.xmind') {
    rawPath += '.xmind';
  }
  const resolved = resolvePath(rawPath);

  // writeXmindFile automatically rehydrates existing _extra sheet/topic properties and non-core ZIP entries
  const stats = writeXmindFile(resolved, uiSheets);
  const nextState = store.recordUiSelection(resolved, {
    activeSheet: Number(data.active_sheet) || 0,
    conversationId: convId,
  });
  const { recentEntries, discovered } = store.collectFiles(wsPaths);
  return {
    status: 'success',
    revision: Number.isInteger(nextState.mcp_revision) ? nextState.mcp_revision : 0,
    file_mtime: getFileMtimeMs(resolved),
    file_path: resolved,
    filename: basename(resolved),
    stats,
    recent_files: recentEntries,
    discovered_files: discovered,
  };
}, 'POST');

app.api('/api/export-xlsx', (data) => {
  const uiSheets = Array.isArray(data.sheets) ? data.sheets : JSON.parse(data.sheets_json || '[]');
  if (!Array.isArray(uiSheets) || uiSheets.length === 0) {
    throw new Error('No mind map sheets available to export.');
  }
  const rawPlat = String(data.platform || '').toLowerCase();
  const rawMode = String(data.mode || 'hierarchy').toLowerCase();
  const mode = ['metersphere', 'tapd'].includes(rawPlat)
    ? rawPlat
    : (['testcase', 'metersphere', 'tapd'].includes(rawMode) ? rawMode : 'hierarchy');
  const lang = data.lang || 'auto';
  const wsPaths = (Array.isArray(data.workspaceUris) ? data.workspaceUris : []).map(uriToPath).filter(Boolean);
  const rawPath = expandUserPath(String(data.file_path || '').trim());
  const baseDir = rawPath ? dirname(resolvePath(rawPath)) : (wsPaths[0] || store.defaultOutputDir);
  const stem = sanitizeFilename(
    rawPath ? basename(rawPath, extname(rawPath)) : uiSheets?.[0]?.rootTopic?.title,
    'MindMap'
  );
  const suffixMap = {
    hierarchy: '.xlsx',
    testcase: '_testcases.xlsx',
    metersphere: '_metersphere.xlsx',
    tapd: '_tapd.xlsx',
  };
  const suffix = suffixMap[mode] || '.xlsx';
  const outXlsx = resolvePath(join(baseDir, `${stem}${suffix}`));
  const buf = exportSheetsToXlsxBuffer(uiSheets, { mode, platform: mode, lang });
  atomicWriteFileSync(outXlsx, buf);
  return {
    status: 'success',
    mode,
    output_filepath: outXlsx,
    filename: basename(outXlsx),
    file_size: buf.length,
  };
}, 'POST');

app.run();
