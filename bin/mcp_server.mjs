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

import { VERSION as PLUGIN_VERSION } from '../lib/interface.mjs';
import { APP_URI, TOOLS, handleToolCall } from '../lib/mcp_tools.mjs';
import { resolveDefaultOutputDir, SharedViewerState } from '../lib/state_store.mjs';
import { ViewerService } from '../lib/viewer.mjs';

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

const toolContext = { store, viewer: new ViewerService(store), defaultOutDir };

// JSON-RPC 2.0 STDIO Server (supports both newline-delimited JSON and Content-Length framing)
const toolNames = new Set(TOOLS.map(tool => tool.name));
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validId = id => typeof id === 'string' || Number.isSafeInteger(id);

function writeRpc(msg, useContentLengthFraming) {
  const payload = JSON.stringify(msg);
  if (useContentLengthFraming) {
    const byteLen = Buffer.byteLength(payload, 'utf8');
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${payload}`);
  } else {
    process.stdout.write(`${payload}\n`);
  }
}

async function dispatchRpc(req, framed, signal) {
  const sendJsonRpc = msg => writeRpc(msg, framed);
  const fail = (code, message, id = null) => sendJsonRpc({ jsonrpc: '2.0', id, error: { code, message } });
  if (!isObject(req) || req.jsonrpc !== '2.0' || typeof req.method !== 'string' ||
      (req.id !== undefined && !validId(req.id))) {
    return fail(-32600, 'Invalid request', validId(req?.id) ? req.id : null);
  }
  const { id, method, params } = req;
  if (id === undefined || signal?.aborted) return;
  if (params !== undefined && !isObject(params)) return fail(-32602, 'params must be an object.', id);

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
      const name = params?.name;
      if (typeof name !== 'string' || !name.trim()) return fail(-32602, 'A tool name is required.', id);
      if (!toolNames.has(name)) return fail(-32602, `Unknown tool: ${name}`, id);
      const args = Object.hasOwn(params, 'arguments') ? params.arguments : {};
      if (!isObject(args)) return fail(-32602, 'Tool arguments must be an object.', id);
      const result = await handleToolCall(name, args, { ...toolContext, signal });
      if (!signal.aborted) sendJsonRpc({ jsonrpc: '2.0', id, result });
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

// Keep file mutations serialized. Cancellation must bypass the queue so that
// a running translation can release its network requests and queued work can stop.
const outstanding = new Map();
function enqueueFrame(text, framed) {
  let req;
  try { req = JSON.parse(text); }
  catch {
    writeRpc({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, framed);
    return;
  }
  if (req?.jsonrpc === '2.0' && req.method === 'notifications/cancelled' && req.id === undefined) {
    outstanding.get(req.params?.requestId)?.abort();
    return;
  }
  let controller;
  if (req?.jsonrpc === '2.0' && req.method === 'tools/call' && validId(req.id)) {
    if (outstanding.has(req.id)) {
      writeRpc({ jsonrpc: '2.0', id: req.id, error: { code: -32600, message: 'Duplicate active request ID' } }, framed);
      return;
    }
    controller = new AbortController();
    outstanding.set(req.id, controller);
  }
  rpcQueue = rpcQueue.then(async () => {
    try { await dispatchRpc(req, framed, controller?.signal); }
    finally { if (controller) outstanding.delete(req.id); }
  });
}

function drainBuffer() {
  if (rxBuf.length > MAX_STDIO_FRAME_BYTES) {
    rxBuf = Buffer.alloc(0);
    return;
  }
  while (rxBuf.length > 0) {
    const headerPeek = rxBuf.subarray(0, Math.min(rxBuf.length, 64)).toString('ascii');
    if (/^Content-Length:/i.test(headerPeek)) {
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
      enqueueFrame(jsonStr, true);
      continue;
    }

    const nlIdx = rxBuf.indexOf(0x0a);
    if (nlIdx < 0) return;
    const lineStr = rxBuf.subarray(0, nlIdx).toString('utf8').trim();
    rxBuf = rxBuf.subarray(nlIdx + 1);
    if (!lineStr) continue;
    enqueueFrame(lineStr, false);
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

// Let pending replies and stdout drain normally after the input stream ends.
