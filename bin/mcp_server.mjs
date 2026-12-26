#!/usr/bin/env node
/**
 * @fileoverview Portable, zero-dependency Node.js MCP Server for Antigravity Xmind Plugin.
 *
 * Implements MCP JSON-RPC 2.0 over STDIO (compatible with protocol revisions 2024-11-05 through 2026-07-28),
 * exposing 12 model tools, 5 MCP-App-only UI tools, and the `ui://xmind/viewer.html` MCP App resource.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  analyzeMap, convertMap, createMap, diffMaps, exportMap,
  listMaps, readMap, searchMaps, translateMap, updateMap, userPath,
} from '../lib/commands.mjs';
import { VERSION as PLUGIN_VERSION } from '../lib/interface.mjs';
import { APP_URI, TOOLS } from '../lib/mcp_tools.mjs';
import { resolveDefaultOutputDir, SharedViewerState } from '../lib/state_store.mjs';
import { extractXmindImages } from '../lib/xmind_codec.mjs';
import { ViewerService, viewerResult } from '../lib/viewer.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = resolvePath(__dirname, '..');
const MAX_STDIO_FRAME_BYTES = 32 * 1024 * 1024;
function parseCliArgs(argv) {
  let dataDir = '';
  let defaultOutputDir = '';
  let uiHtmlPath = join(PLUGIN_ROOT, 'ui', 'viewer.html');

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--data-dir=')) dataDir = arg.slice('--data-dir='.length);
    else if (arg === '--data-dir' && argv[i + 1]) dataDir = argv[++i];
    else if (arg.startsWith('--default-output-dir=')) defaultOutputDir = arg.slice('--default-output-dir='.length);
    else if (arg === '--default-output-dir' && argv[i + 1]) defaultOutputDir = argv[++i];
    else if (arg.startsWith('--ui-html=')) uiHtmlPath = arg.slice('--ui-html='.length);
    else if (arg === '--ui-html' && argv[i + 1]) uiHtmlPath = argv[++i];
  }
  return { dataDir, defaultOutputDir, uiHtmlPath };
}

const cliOpts = parseCliArgs(process.argv.slice(2));
const defaultOutDir = cliOpts.defaultOutputDir
  ? resolvePath(cliOpts.defaultOutputDir)
  : resolveDefaultOutputDir();
const store = new SharedViewerState({
  dataDir: cliOpts.dataDir,
  defaultOutputDir: defaultOutDir,
});

const viewer = new ViewerService(store);
function appResult(action) {
  const payload = viewerResult(action);
  const summary = payload.sheets ? {
    status: payload.status, mode: payload.mode, file_path: payload.file_path, filename: payload.filename,
    root_title: payload.sheets[payload.active_sheet]?.rootTopic.title, active_sheet: payload.active_sheet,
    stats: payload.stats, sidecar_link: 'sidecar://xmind/xmind_viewer/ui.html',
  } : payload;
  return textToolResult(summary, { structuredContent: payload, isError: payload.status === 'error' });
}

async function translateSingleText(text, targetLang) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return { ok: true, value: text };
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(trimmed)}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const res = await fetch(url, { signal: ctrl.signal, redirect: 'error' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (Array.isArray(data?.[0])) {
        return { ok: true, value: data[0].map((seg) => seg?.[0] || '').join('') || text };
      }
      return { ok: true, value: text };
    } catch (err) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
      } else {
        return { ok: false, value: text, error: err instanceof Error ? err.message : String(err) };
      }
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, value: text };
}

async function translateTexts(uniqueTitles, targetLang, concurrency = 6) {
  const cache = new Map();
  let successCount = 0;
  let failCount = 0;
  let lastErr = '';
  let cursor = 0;

  async function worker() {
    while (cursor < uniqueTitles.length) {
      const idx = cursor++;
      const orig = uniqueTitles[idx];
      const res = await translateSingleText(orig, targetLang);
      cache.set(orig, res.value);
      if (res.ok) successCount++;
      else {
        failCount++;
        lastErr = res.error || 'network failure';
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, uniqueTitles.length) }, () => worker()));

  if (uniqueTitles.length > 0 && successCount === 0) {
    throw new Error(`Translation service unreachable (${lastErr}).`);
  }

  return { cache, failCount };
}

function validateOptions(name, args) {
  const tool = TOOLS.find(t => t.name === name);
  if (!tool) throw new Error(`Unknown tool: ${name}`);
  const { properties, required = [] } = tool.inputSchema;
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Arguments must be an object.');
  // Validate bridge arguments here as well as in clients. A missing filename
  // or language must never silently create a map or change a preference.
  if (name.startsWith('app_')) {
    for (const key of required) {
      if (!Object.hasOwn(args, key)) throw new Error('Missing required argument for ' + name + ': ' + key);
    }
  }
  for (const [key, value] of Object.entries(args)) {
    if (!Object.hasOwn(properties, key)) throw new Error(`Unsupported argument for ${name}: ${key}`);
    const { type, enum: choices } = properties[key];
    if (choices && key !== 'format' && !choices.includes(value)) throw new Error(`Invalid ${key}: ${value}`);
    // *_json fields also accept direct structured payloads from local callers.
    if (type === 'string' && !key.endsWith('_json') && typeof value !== 'string') throw new Error(`${key} must be text.`);
    if (type === 'number' && !Number.isFinite(value)) throw new Error(`${key} must be numeric.`);
    if (type === 'boolean' && typeof value !== 'boolean') throw new Error(`${key} must be true or false.`);
    if (type === 'integer' && (!Number.isSafeInteger(value) || (value < 0 && key !== 'rev'))) throw new Error(`Invalid integer: ${key}`);
  }
}

function textToolResult(obj, { structuredContent, isError = false } = {}) {
  const res = {
    content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }],
    isError,
  };
  if (structuredContent !== undefined) {
    res.structuredContent = structuredContent;
  }
  return res;
}

async function handleToolCall(name, args = {}) {
  try {
    validateOptions(name, args);
    if (name === 'open_xmind_viewer' || name === 'app_load_xmind') {
      return appResult(() => viewer.load({
        file: args.file_path, activeSheet: args.active_sheet,
        workspacePaths: [process.cwd()], broadcast: name === 'open_xmind_viewer',
      }));
    }
    if (name === 'app_get_initial_state') {
      return appResult(() => args.poll ? viewer.poll(args) : viewer.load({ workspacePaths: [process.cwd()] }));
    }

    if (name === 'app_set_lang') {
      const lang = args.lang;
      store.setUiLanguage(lang);
      const payload = { status: 'success', ui_lang: lang };
      return textToolResult(payload, { structuredContent: payload });
    }

    if (name === 'app_save_xmind') return appResult(() => viewer.save(args));
    if (name === 'app_export_xlsx') return appResult(() => viewer.exportExcel(args));

    const commands = {
      create_mind_map: () => createMap(args, defaultOutDir),
      read_xmind_file: () => readMap(args),
      update_mind_map: () => updateMap(args, defaultOutDir),
      analyze_mind_map: () => analyzeMap(args),
      convert_to_xmind: () => convertMap(args, defaultOutDir),
      diff_mind_maps: () => diffMaps(args, defaultOutDir),
      search_mind_map: () => searchMaps(args),
      export_xmind: () => exportMap(args),
      list_xmind_files: () => listMaps(args, defaultOutDir),
      translate_xmind_titles: () => translateMap(args, translateTexts, defaultOutDir),
    };
    if (Object.hasOwn(commands, name)) {
      const data = await commands[name]();
      const viewed = data.output_diff_path || data.file_path;
      if (viewed && !data.dry_run) {
        store.recordFile(viewed, { activeSheet: args.sheet_index ?? data.active_sheet });
        data.sidecar_link = 'sidecar://xmind/xmind_viewer/ui.html';
      }
      return textToolResult({ status: 'success', data, ...(name === 'read_xmind_file' ? { stats: data.stats } : {}) });
    }

    if (name === 'extract_xmind_images') {
      const srcPath = userPath(args.file_path);
      const returnMultimodal = args.return_multimodal_images !== false && args.include_vision_blocks !== false;
      const maxImages = Number.isInteger(args.max_images) ? Math.max(0, Math.min(30, args.max_images)) : 12;
      const extracted = extractXmindImages(srcPath, {
        outputDir: args.output_dir || null,
        includeBase64: returnMultimodal && maxImages > 0,
        includeUnreferenced: args.include_unreferenced,
      });

      const metaImages = extracted.images.map(({ base64_data, ...rest }, i) => ({
        ...rest, ...(base64_data && i >= maxImages ? { inline_status: 'count_limit' } : {}),
      }));
      const contentBlocks = [
        {
          type: 'text',
          text: JSON.stringify(
            {
              status: 'success',
              ...extracted,
              images: metaImages,
            },
            null,
            2
          ),
        },
      ];

      if (returnMultimodal && maxImages > 0) {
        for (const img of extracted.images.slice(0, maxImages)) {
          if (img.base64_data) {
            contentBlocks.push({
              type: 'image',
              data: img.base64_data,
              mimeType: img.mime_type,
            });
          }
        }
      }
      return { content: contentBlocks, isError: false };
    }

    return textToolResult({ status: 'error', message: `Unknown tool: ${name}` }, { isError: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return textToolResult({ status: 'error', message: msg, code: err.code, candidates: err.candidates }, { isError: true });
  }
}

// JSON-RPC 2.0 STDIO Server (supports both newline-delimited JSON and Content-Length framing)
let useContentLengthFraming = false;

function sendJsonRpc(msg) {
  const payload = JSON.stringify(msg);
  if (useContentLengthFraming) {
    const byteLen = Buffer.byteLength(payload, 'utf8');
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${payload}`);
  } else {
    process.stdout.write(`${payload}\n`);
  }
}

async function dispatchRpc(req) {
  if (!req || typeof req !== 'object') return;
  const { id, method, params } = req;

  // Notifications have no `id`
  if (id === undefined || id === null) {
    return;
  }

  try {
    if (method === 'initialize') {
      const clientProto = params?.protocolVersion || '2024-11-05';
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: clientProto,
          capabilities: {
            tools: { listChanged: false },
            resources: { listChanged: false, subscribe: false },
          },
          serverInfo: {
            name: 'xmind-mcp',
            version: PLUGIN_VERSION,
          },
        },
      });
      return;
    }

    if (method === 'ping') {
      sendJsonRpc({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      sendJsonRpc({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};
      const result = await handleToolCall(toolName, toolArgs);
      sendJsonRpc({ jsonrpc: '2.0', id, result });
      return;
    }

    if (method === 'resources/list') {
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: APP_URI,
              name: 'Xmind Viewer',
              title: 'Xmind Viewer',
              description: 'Interactive bilingual (EN/中文) Xmind mind map viewer and editor',
              mimeType: 'text/html;profile=mcp-app',
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      });
      return;
    }

    if (method === 'resources/read') {
      const uri = params?.uri;
      if (uri !== APP_URI) {
        sendJsonRpc({
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Resource not found: ${uri}` },
        });
        return;
      }
      const html = existsSync(cliOpts.uiHtmlPath)
        ? readFileSync(cliOpts.uiHtmlPath, 'utf8')
        : '<!DOCTYPE html><html><body>Xmind Viewer UI missing</body></html>';
      sendJsonRpc({
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri: APP_URI,
              mimeType: 'text/html;profile=mcp-app',
              text: html,
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      });
      return;
    }

    sendJsonRpc({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    sendJsonRpc({
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
    });
  }
}

let rxBuf = Buffer.alloc(0);
let rpcQueue = Promise.resolve();

function enqueueRpc(req) {
  rpcQueue = rpcQueue.then(() => dispatchRpc(req)).catch(() => {});
}

function drainBuffer() {
  if (rxBuf.length > MAX_STDIO_FRAME_BYTES) {
    rxBuf = Buffer.alloc(0);
    return;
  }
  while (rxBuf.length > 0) {
    const headerPeek = rxBuf.subarray(0, Math.min(rxBuf.length, 64)).toString('ascii');
    if (/^Content-Length:/i.test(headerPeek)) {
      useContentLengthFraming = true;
      const sepIdx = rxBuf.indexOf('\r\n\r\n');
      if (sepIdx < 0) return;
      const headerStr = rxBuf.subarray(0, sepIdx).toString('ascii');
      const m = headerStr.match(/Content-Length:\s*(\d+)/i);
      if (!m) {
        rxBuf = rxBuf.subarray(sepIdx + 4);
        continue;
      }
      const bodyLen = parseInt(m[1], 10);
      if (bodyLen > MAX_STDIO_FRAME_BYTES) {
        rxBuf = Buffer.alloc(0);
        return;
      }
      const totalFrame = sepIdx + 4 + bodyLen;
      if (rxBuf.length < totalFrame) return;
      const jsonStr = rxBuf.subarray(sepIdx + 4, totalFrame).toString('utf8');
      rxBuf = rxBuf.subarray(totalFrame);
      try {
        enqueueRpc(JSON.parse(jsonStr));
      } catch {}
      continue;
    }

    const nlIdx = rxBuf.indexOf(0x0a);
    if (nlIdx < 0) return;
    const lineStr = rxBuf.subarray(0, nlIdx).toString('utf8').trim();
    rxBuf = rxBuf.subarray(nlIdx + 1);
    if (!lineStr) continue;
    try {
      enqueueRpc(JSON.parse(lineStr));
    } catch {}
  }
}

if (process.argv.includes('--version')) {
  process.stdout.write(`xmind-mcp ${PLUGIN_VERSION}\n`);
  process.exit(0);
}

process.stdin.on('data', (chunk) => {
  rxBuf = Buffer.concat([rxBuf, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
  drainBuffer();
});

process.stdin.on('end', () => process.exit(0));
process.stdin.on('close', () => process.exit(0));
