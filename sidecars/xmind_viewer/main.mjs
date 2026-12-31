/** Antigravity Xmind Viewer sidecar. The full-screen app shares this backend. */
import { readFileSync } from 'node:fs';
import { SidecarApp } from 'sidecar_sdk';
import { isUnsafeDefaultScanDir, SharedViewerState, uriToPath } from '../../lib/state_store.mjs';
import { ViewerService, viewerResult } from '../../lib/viewer.mjs';

const store = new SharedViewerState();
const viewer = new ViewerService(store);
const app = new SidecarApp();
const html = () => readFileSync(new URL('ui.html', import.meta.url), 'utf8');
const context = data => ({
  workspacePaths: (Array.isArray(data.workspaceUris) ? data.workspaceUris : [])
    .map(uriToPath)
    .filter(p => p && !isUnsafeDefaultScanDir(p)),
  conversationId: typeof data.conversationId === 'string' ? data.conversationId : '',
});

app.page('/', html);
app.page('/ui.html', html);
app.api('/api/poll', data => viewerResult(() => viewer.poll(data)), 'GET');
app.api('/api/lang', data => viewerResult(() => {
  store.setUiLanguage(data?.lang);
  return { status: 'success', ui_lang: data.lang };
}), 'POST');
app.api('/api/state', data => viewerResult(() => viewer.load({
  ...context(data), file: data.file, activeSheet: data.active_sheet,
})), 'POST');
app.api('/api/load', data => viewerResult(() => {
  if (!data.file_path) throw new Error('File path is required.');
  return viewer.load({ ...context(data), file: data.file_path, activeSheet: data.active_sheet });
}), 'POST');
app.api('/api/save', data => viewerResult(() => viewer.save(data, context(data))), 'POST');
app.api('/api/export-xlsx', data => viewerResult(() => viewer.exportExcel(data, context(data).workspacePaths)), 'POST');

app.run();
