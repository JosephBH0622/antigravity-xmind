/** Shared file lifecycle for the Antigravity side pane and full-screen app. */
import { statSync } from 'node:fs';
import { basename, dirname, extname } from 'node:path';
import { exportViewerSheet, mapPath, publicSheet, recoverMap, userPath, validateNewSheet } from './commands.mjs';
import { canonicalPath, checkVersion, fileVersion, interruptedDraft, planOutput, samePathAlias } from './files.mjs';
import { VERSION, toolError } from './interface.mjs';
import { checkedIndex } from './workbook.mjs';
import { readXmindFile, viewerImages, writeXmindFile } from './xmind_codec.mjs';

function inputPath(raw) {
  const path = userPath(raw);
  if (extname(path).toLowerCase() !== '.xmind') throw new Error('Only .xmind files can be opened.');
  return path;
}

function readSheets(data) {
  const sheets = data.sheets ?? JSON.parse(String(data.sheets_json).replace(/^\uFEFF/, ''));
  if (!Array.isArray(sheets) || !sheets.length) throw new Error('An empty workbook cannot be saved.');
  return sheets;
}

export class ViewerService {
  constructor(store) {
    this.store = store;
    // Preserve the exact source of a pending draft. If it is evicted, never
    // silently substitute resources from the changed file on disk.
    this.snapshots = new Map();
    this.revisions = new Map();
  }

  cache(path, book) {
    const key = canonicalPath(path) + '\0' + book.fileVersion;
    this.snapshots.delete(key);
    this.snapshots.set(key, book);
    let bytes = 0;
    let count = 0;
    for (const [id, value] of [...this.snapshots.entries()].reverse()) {
      count++;
      for (const entry of value.archiveEntries.values()) bytes += entry.length;
      if (id !== key && (bytes > 128 * 1024 * 1024 || count > 5)) this.snapshots.delete(id);
    }
  }

  fileLists(workspacePaths) {
    const { recentEntries, discovered } = this.store.collectFiles(workspacePaths);
    return { recent_files: recentEntries, discovered_files: discovered };
  }

  load({ file, activeSheet, conversationId = '', workspacePaths = [], broadcast = false } = {}) {
    // Reading selection metadata is cheap. Defer workspace traversal until
    // the newly opened file is in recents, so an explicit open only scans once.
    const raw = this.store.loadRaw();
    const chosen = file ? inputPath(file) : this.store.resolveTargetFile({ conversationId, workspacePaths });
    const base = {
      status: 'success', version: VERSION, revision: raw.mcp_revision || 0, ui_lang: raw.ui_lang || null,
      default_output_dir: this.store.defaultOutputDir,
    };
    if (!chosen) return { ...base, ...this.fileLists(workspacePaths), mode: 'welcome', sheets: [], file_mtime: 0 };
    const book = readXmindFile(chosen, { retainArchive: true });
    const local = raw.per_conversation?.[conversationId];
    const preferred = samePathAlias(local?.file_path, chosen) && local.seen_mcp_revision >= base.revision
      ? local.active_sheet : samePathAlias(raw.last_opened, chosen) ? raw.active_sheet : undefined;
    const fallback = Number.isInteger(preferred) && preferred >= 0 && preferred < book.sheets.length
      ? preferred : book.activeSheetIndex;
    const index = activeSheet === undefined ? fallback : checkedIndex(activeSheet, book.sheets.length);
    const next = broadcast ? this.store.recordFile(chosen, { activeSheet: index })
      : this.store.recordUiSelection(chosen, { activeSheet: index, conversationId });
    this.cache(chosen, book);
    const { image_data, ...imageStatus } = viewerImages(chosen, book);
    const draft = interruptedDraft(chosen);
    return {
      ...base, ...(draft ? { interrupted_draft: draft } : {}), mode: 'map', file_path: chosen, filename: basename(chosen), revision: next.mcp_revision || 0,
      active_sheet: index, stats: book.stats, sheets: book.sheets.map(s => publicSheet(s)),
      file_mtime: book.fileMtime, file_version: book.fileVersion,
      ...this.fileLists(workspacePaths),
      thumbnails: image_data, ...imageStatus,
    };
  }

  poll(data) {
    const raw = this.store.loadRaw();
    const revision = raw.mcp_revision || 0;
    let changed = false, mtime = 0;
    if (data.file) {
      const path = inputPath(data.file);
      const st = statSync(path, { throwIfNoEntry: false });
      mtime = st?.mtimeMs || 0;
      if (data.version && st) {
        const key = [st.dev, st.ino, st.size, st.ctimeMs, st.mtimeMs].join('-');
        if (this.revisions.get(path)?.key !== key) {
          if (this.revisions.size >= 30) this.revisions.clear();
          this.revisions.set(path, { key, digest: fileVersion(path) });
        }
        changed = this.revisions.get(path).digest !== data.version;
      } else changed = !st || (!!Number(data.mtime) && Number(data.mtime) !== mtime);
    }
    return {
      status: 'success', unchanged: revision === Number(data.rev) && !changed,
      revision, file_mtime: mtime, file_changed_on_disk: changed,
      last_opened: raw.last_opened || null, filename: raw.last_opened ? basename(raw.last_opened) : null,
      ui_lang: raw.ui_lang || null,
    };
  }

  save(data, { conversationId = '', workspacePaths = [] } = {}) {
    if (data.recover_draft !== undefined) {
      return { status: 'success', ...recoverMap(data) };
    }
    const sheets = readSheets(data);
    const index = checkedIndex(data.active_sheet ?? 0, sheets.length);
    const dir = workspacePaths[0] || this.store.defaultOutputDir;
    const fresh = data.create_new === true || !data.file_path;
    const firstTitle = fresh ? sheets.map(validateNewSheet)[0].rootTitle : sheets[0]?.rootTopic?.title;
    const target = mapPath(data.file_path || null, firstTitle, dir);
    let plan, book;
    if (fresh) {
      try { plan = planOutput(target, { automatic: !data.file_path, overwrite: data.overwrite }); }
      catch (err) {
        if (err.code === 'OUTPUT_EXISTS') err.existingVersion = fileVersion(target);
        throw err;
      }
      if (plan.expectedVersion !== null || data.expected_version !== undefined) {
        checkVersion(plan.path, data.expected_version, plan.expectedVersion);
      }
    } else {
      if (!data.expected_version) {
        throw Object.assign(new Error('Reload the workbook before saving. Its source version is missing.'), { code: 'VERSION_CONFLICT' });
      }
      const key = canonicalPath(target) + '\0' + data.expected_version;
      book = this.snapshots.get(key);
      if (!book) {
        checkVersion(target, data.expected_version);
        book = readXmindFile(target, { retainArchive: true });
        checkVersion(target, data.expected_version, book.fileVersion);
      }
      plan = data.save_copy ? planOutput(mapPath(null, basename(target, extname(target)) + '_copy', dirname(target)),
        { automatic: true, inputs: [target] }) : { path: target, expectedVersion: book.fileVersion };
    }
    const stats = writeXmindFile(plan.path, sheets, {
      ...plan, archiveEntries: book?.archiveEntries ?? new Map(), originalSheets: book?.sheets, activeSheetId: sheets[index].id,
    });
    // A copy request may be the user's only remaining draft. Cache only
    // bytes that really belong to this save, never an intervening edit.
    try {
      const saved = readXmindFile(plan.path, { retainArchive: true });
      if (saved.fileVersion === stats.file_version) this.cache(plan.path, saved);
    } catch { /* The next save verifies the version before writing. */ }
    const next = this.store.recordUiSelection(plan.path, { conversationId, activeSheet: index });
    return {
      status: 'success', revision: next.mcp_revision || 0, file_mtime: stats.file_mtime,
      file_version: stats.file_version, file_path: plan.path, filename: basename(plan.path),
      active_sheet: index, stats, ...(stats.recovery ? { recovery: stats.recovery } : {}), ...this.fileLists(workspacePaths),
    };
  }

  exportExcel(data, workspacePaths = []) {
    const sheets = readSheets(data);
    const path = data.file_path || mapPath(null, sheets[0].rootTopic.title, workspacePaths[0] || this.store.defaultOutputDir);
    return { status: 'success', ...exportViewerSheet({ ...data, file_path: path }, sheets) };
  }
}

export function viewerResult(action) {
  try { return action(); }
  catch (err) {
    const data = toolError(err);
    return { ...data, error: data.message,
      ...(data.code === 'OUTPUT_EXISTS' ? { existing_version: err.existingVersion } : {}) };
  }
}
