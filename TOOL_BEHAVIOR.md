# MCP tool behavior · 工具行为

Antigravity Xmind v2.4.4 · [English guide](README.md) · [中文指南](README.zh-CN.md) · [Privacy](PRIVACY.md)

Each row describes one tested call. The tool name links to its complete schema and handler. The two test links show the successful call and an error case. The suite compares workspace bytes before and after each successful call and records fetch destinations with a local stub.

每行对应一次实测。点击工具名可查看完整参数与处理函数，测试链接分别指向成功和失败用例。测试核对工作区的文件内容变化，并用本地模拟服务记录请求目标。

## Side effects · 文件与网络

| Tool · 工具 | Example parameters · 示例参数 | Operation · 操作 | Files created or changed · 文件变化 | Remote host · 远程域名 | Tests · 测试 |
| --- | --- | --- | --- | --- | --- |
| [`open_xmind_viewer`](./lib/mcp_tools.mjs#L146) | `file_path` | Open and broadcast · 打开并通知查看器 | `state/viewer_state.json` | — | [OK](./test/tool_behavior.mjs#L18) · [Error](./test/guardrails.mjs#L45) |
| [`create_mind_map`](./lib/mcp_tools.mjs#L172) | `title`, `output_path` | Create a named map · 新建导图 | `created.xmind`, `state/viewer_state.json` | — | [OK](./test/tool_behavior.mjs#L19) · [Error](./test/guardrails.mjs#L46) |
| [`read_xmind_file`](./lib/mcp_tools.mjs#L222) | `file_path` | Read all sheets · 读取全部画布 | `state/viewer_state.json` | — | [OK](./test/tool_behavior.mjs#L21) · [Error](./test/guardrails.mjs#L47) |
| [`update_mind_map`](./lib/mcp_tools.mjs#L260) | `file_path`, `operations_json`, `output_path` | Save an edited copy · 将修改另存为副本 | `copy.xmind`, `state/viewer_state.json` | — | [OK](./test/tool_behavior.mjs#L22) · [Error](./test/guardrails.mjs#L48) |
| [`analyze_mind_map`](./lib/mcp_tools.mjs#L291) | `file_path` | Analyze structure · 分析结构 | `state/viewer_state.json` | — | [OK](./test/tool_behavior.mjs#L26) · [Error](./test/guardrails.mjs#L49) |
| [`diff_mind_maps`](./lib/mcp_tools.mjs#L314) | `base_file_path`, `target_file_path`, `output_diff_path` | Write a visual comparison · 生成对比图 | `diff.xmind`, `state/viewer_state.json` | — | [OK](./test/tool_behavior.mjs#L27) · [Error](./test/guardrails.mjs#L50) |
| [`search_mind_map`](./lib/mcp_tools.mjs#L352) | `file_path`, `query` | Find a topic · 查找节点 | — | — | [OK](./test/tool_behavior.mjs#L29) · [Error](./test/guardrails.mjs#L51) |
| [`convert_to_xmind`](./lib/mcp_tools.mjs#L394) | `source_filepath`, `output_filepath` | Import Markdown · 导入 Markdown | `import.xmind`, `state/viewer_state.json` | — | [OK](./test/tool_behavior.mjs#L30) · [Error](./test/guardrails.mjs#L52) |
| [`export_xmind`](./lib/mcp_tools.mjs#L414) | `file_path`, `format`, `output_filepath` | Export an outline · 导出大纲 | `outline.md` | — | [OK](./test/tool_behavior.mjs#L32) · [Error](./test/guardrails.mjs#L53) |
| [`extract_xmind_images`](./lib/mcp_tools.mjs#L449) | `file_path`, `return_multimodal_images` | Read image metadata only · 仅读取图片元数据 | — | — | [OK](./test/tool_behavior.mjs#L34) · [Error](./test/guardrails.mjs#L54) |
| [`list_xmind_files`](./lib/mcp_tools.mjs#L523) | `directory` | List maps · 列出导图 | — | — | [OK](./test/tool_behavior.mjs#L36) · [Error](./test/guardrails.mjs#L55) |
| [`translate_xmind_titles`](./lib/mcp_tools.mjs#L633) | `source_filepath`, `target_lang`, `output_filepath` | Translate titles via an offline Google stub · 模拟在线标题翻译 | `de.xmind`, `state/viewer_state.json` | `translate.googleapis.com` | [OK](./test/tool_behavior.mjs#L37) · [Error](./test/guardrails.mjs#L56) |
| [`app_get_initial_state`](./lib/mcp_tools.mjs#L672) | `poll`, `rev` | Poll without selecting · 轮询状态 | — | — | [OK](./test/tool_behavior.mjs#L40) · [Error](./test/guardrails.mjs#L57) |
| [`app_load_xmind`](./lib/mcp_tools.mjs#L681) | `file_path` | Select a map · 切换导图 | `state/viewer_state.json` | — | [OK](./test/tool_behavior.mjs#L41) · [Error](./test/guardrails.mjs#L58) |
| [`app_save_xmind`](./lib/mcp_tools.mjs#L697) | `file_path`, `sheets_json`, `create_new` | Save a new workbook · 保存新工作簿 | `draft.xmind`, `state/viewer_state.json` | — | [OK](./test/tool_behavior.mjs#L42) · [Error](./test/guardrails.mjs#L59) |
| [`app_set_lang`](./lib/mcp_tools.mjs#L714) | `lang` | Save a language preference · 保存界面语言 | `state/viewer_state.json` | — | [OK](./test/tool_behavior.mjs#L44) · [Error](./test/guardrails.mjs#L60) |
| [`app_export_xlsx`](./lib/mcp_tools.mjs#L729) | `file_path`, `sheets_json`, `mode`, `output_filepath` | Export a hierarchy workbook · 导出层级表格 | `tree.xlsx` | — | [OK](./test/tool_behavior.mjs#L45) · [Error](./test/guardrails.mjs#L61) |

## Other modes · 其他模式

- `state/viewer_state.json` uses the test data directory. Reading or analyzing a map may update history. `app_get_initial_state` can also load a map. Polling alone leaves history unchanged.
- These examples use copies. An update can edit in place. Creating a replacement requires explicit overwrite permission. An export may return text without writing. Image extraction can save files when given an output directory.
- Only plugin translation without a dictionary can contact Google directly. A supplied dictionary never falls back to the network. Git comparisons use a local Git process and its configuration. The Agensi URL is a [website link](./tools/site.mjs#L93).

- 测试目录中的 `state/viewer_state.json` 保存查看器偏好和历史。读取或分析导图可更新历史，单独轮询不会。加载初始导图时可以更新历史。
- 更新可以原地保存。创建时替换已有文件需明确授权。导出可以只返回文本，提取图片时指定输出目录可以写入文件。
- 插件未提供翻译词典时才可能直接请求 Google。独立技能始终使用离线词典。Git 对比依赖本机 Git 及其配置。Agensi 地址是项目网页上的链接。

## Reproduce · 复验

```sh
node tools/build.mjs --check
node test/run_tests.mjs
```
