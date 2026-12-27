/** Executed examples for TOOL_BEHAVIOR.md. Every path is relative to a fresh workspace. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createMap } from '../lib/commands.mjs';
import { fileVersion } from '../lib/files.mjs';
import { TOOLS } from '../lib/mcp_tools.mjs';

const prefs = 'state/viewer_state.json';
const input = 'input.xmind';
const source = { file_path: input };
const edited = JSON.stringify([{ title: 'Design', rootTopic: { id: 'example', title: 'Plan', children: [] } }]);
function example(en, zh, args, writes = [], host = '') {
  return { en, zh, args, writes, host };
}

export const examples = {
  open_xmind_viewer: example('Open and broadcast', '打开并通知查看器', source, [prefs]),
  create_mind_map: example('Create a named map', '新建导图',
    { title: 'Plan', output_path: 'created.xmind' }, ['created.xmind', prefs]),
  read_xmind_file: example('Read all sheets', '读取全部画布', source, [prefs]),
  update_mind_map: example('Save an edited copy', '将修改另存为副本', {
    ...source, operations_json: JSON.stringify([{ action: 'rename', target_path: '/', title: 'Edit' }]),
    output_path: 'copy.xmind',
  }, ['copy.xmind', prefs]),
  analyze_mind_map: example('Analyze structure', '分析结构', source, [prefs]),
  diff_mind_maps: example('Write a visual comparison', '生成对比图',
    { base_file_path: input, target_file_path: 'other.xmind', output_diff_path: 'diff.xmind' }, ['diff.xmind', prefs]),
  search_mind_map: example('Find a topic', '查找节点', { ...source, query: 'Before' }),
  convert_to_xmind: example('Import Markdown', '导入 Markdown',
    { source_filepath: 'input.md', output_filepath: 'import.xmind' }, ['import.xmind', prefs]),
  export_xmind: example('Export an outline', '导出大纲',
    { ...source, format: 'markdown', output_filepath: 'outline.md' }, ['outline.md']),
  extract_xmind_images: example('Read image metadata only', '仅读取图片元数据',
    { ...source, return_multimodal_images: false }),
  list_xmind_files: example('List maps', '列出导图', { directory: '.' }),
  translate_xmind_titles: example('Translate titles via an offline Google stub', '模拟在线标题翻译',
    { source_filepath: input, target_lang: 'de', output_filepath: 'de.xmind' },
    ['de.xmind', prefs], 'translate.googleapis.com'),
  app_get_initial_state: example('Poll without selecting', '轮询状态', { poll: true, rev: 0 }),
  app_load_xmind: example('Select a map', '切换导图', source, [prefs]),
  app_save_xmind: example('Save a new workbook', '保存新工作簿',
    { file_path: 'draft.xmind', sheets_json: edited, create_new: true }, ['draft.xmind', prefs]),
  app_set_lang: example('Save a language preference', '保存界面语言', { lang: 'zh' }, [prefs]),
  app_export_xlsx: example('Export a hierarchy workbook', '导出层级表格',
    { ...source, sheets_json: edited, mode: 'hierarchy', output_filepath: 'tree.xlsx' }, ['tree.xlsx']),
};

function snapshot(dir) {
  const files = new Map();
  function walk(relative) {
    for (const entry of readdirSync(join(dir, relative), { withFileTypes: true })) {
      const key = relative ? relative + '/' + entry.name : entry.name;
      if (entry.isDirectory()) walk(key);
      else files.set(key, fileVersion(join(dir, key)));
    }
  }
  walk('');
  return files;
}

export async function checkToolBehavior({ test, withMcp, tmpDir, png }) {
  await test('All documented tool examples match actual file effects and mocked network destinations', async () => {
    assert.deepEqual(Object.keys(examples), TOOLS.map(t => t.name));
    for (const { name, inputSchema, annotations } of TOOLS) {
      const { args, writes, host } = examples[name];
      assert.equal(annotations.openWorldHint, Boolean(host), name);
      for (const key of Object.keys(args)) assert.ok(Object.hasOwn(inputSchema.properties, key), name + '.' + key);
      const workDir = join(tmpDir, 'behavior', name);
      mkdirSync(workDir, { recursive: true });
      const path = f => join(workDir, f);
      const requestLog = join(tmpDir, name + '.requests');
      writeFileSync(path('fixture.png'), png);
      writeFileSync(path('input.md'), '# Plan\n- Review\n');
      createMap({ title: 'Before', topics_json: [{ title: 'Image', image_path: path('fixture.png') }], output_path: path(input) }, workDir);
      createMap({ title: 'After', output_path: path('other.xmind') }, workDir);
      const before = snapshot(workDir);
      await withMcp(async rpc => {
        const { result, error } = await rpc('tools/call', { name, arguments: args });
        assert.ifError(error);
        assert.equal(result.isError, false, name + ' ' + result.content[0].text.slice(0, 180));
        assert.equal(JSON.parse(result.content[0].text).status, 'success');
      }, { workDir, dataDir: path('state'), requestLog, mockTranslation: true });
      const after = snapshot(workDir);
      const all = new Set([...before.keys(), ...after.keys()]);
      const changed = [...all].filter(f => before.get(f) !== after.get(f));
      assert.deepEqual(changed.sort(), [...writes].sort(), name);
      const urls = existsSync(requestLog) ? readFileSync(requestLog, 'utf8').trim().split('\n')
        .map(line => new URL(JSON.parse(line).url).hostname) : [];
      assert.deepEqual([...new Set(urls)], host ? [host] : [], name);
    }
    console.log(`    Verified file changes and network conditions for ${TOOLS.length}/${TOOLS.length} tools.`);
  });
}
