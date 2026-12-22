# Antigravity Xmind 思维导图插件

[![CI](https://github.com/JosephBH0622/antigravity-xmind/actions/workflows/ci.yml/badge.svg)](https://github.com/JosephBH0622/antigravity-xmind/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-orange.svg)](./LICENSE)

[English](./README.md) | 简体中文

零外部依赖、跨平台开箱即用的 Google Antigravity **Xmind（`.xmind`）侧边栏可视化查看器与 MCP 工具集插件**，完整支持 **中/英双语（`中文 / EN`）** 界面与指令交互。

## 一键安装

直接克隆至 Antigravity 全局插件目录即可自动加载，无需编译，也无需安装 Python 或任何第三方依赖：

**macOS / Linux：**

```bash
git clone https://github.com/JosephBH0622/antigravity-xmind.git ~/.gemini/config/plugins/xmind
```

**Windows (PowerShell)：**

```powershell
git clone https://github.com/JosephBH0622/antigravity-xmind.git "$env:USERPROFILE\.gemini\config\plugins\xmind"
```

克隆完成后，Antigravity 会自动识别并启用 `xmind` 插件（包含 `xmind_mcp` 服务端、`xmind/xmind_viewer` 侧边栏面板、配套技能与 `sidecar://` 一键跳转规则）。

## 核心特性

- **零外部依赖、跨平台即装即用**：100% 基于 Antigravity 内置 Node 运行时（`node:zlib` + `sidecar_sdk`）构建，不依赖本地 Python、`uv` 或任何第三方 `node_modules`，在 **Linux、macOS、Windows** 上均可直接运行。
- **对话内一键胶囊直达侧边栏（`sidecar://`）**：每次创建、增量修改、格式转换或读取 `.xmind` 文件后，AI 都会在回复中自动附上 `[🧠 文件名.xmind](sidecar://xmind/xmind_viewer/ui.html)` 胶囊按钮，点击即可直接在右侧边栏打开导图，并支持按对话 ID 独立记忆打开状态。
- **中英双语交互式侧边栏查看与编辑器**：
  - 自动识别系统语言，顶栏支持 **`EN / 中文`** 一键无缝切换，完美跟随宿主深色/浅色主题；
  - **三种视图模式**：左右平衡思维导图、右侧逻辑图、层级大纲视图，支持多画布（Sheet）标签、多导图快捷切换条与关键词高亮搜索；
  - **画布原位编辑与无损写回**：双击任意节点原位改名，支持方向键（`↑ ↓ ← →`）在分支间快速导航、`Tab` 新增子节点、`Enter` 新增同级节点、`Delete` 删除、`Ctrl/⌘+Z` 多步撤销、`Ctrl/⌘+S` 原子写回 `.xmind`（**自动保留原 Xmind 桌面端文件中的附件资源、主题样式、图标标记与超链接**）；
  - **导出与 AI 协同**：一键复制整张导图为 Markdown 大纲（`复制MD`）、导出高清矢量图（`SVG`）、将选中分支插入聊天输入框（`引用到对话`）或一键让 AI 深化选中节点（`AI 扩展节点`）。
- **9 项完备 MCP 工具**：覆盖导图创建、读取、**大导图局部增量修改（`update_mind_map`）**、中英双语结构诊断（`analyze_mind_map`）、多格式导入（`.md` / `.txt` / `.html` / `.docx` / `.xlsx` / `.csv` / `.tsv` → `.xmind`）、逆向导出（`.xmind` → Markdown / Mermaid / JSON）以及多语言标题翻译。

## MCP 工具一览（`xmind_mcp`）

| 工具名称 | 功能说明 |
| :--- | :--- |
| `open_xmind_viewer` | 在内置侧边栏窗口（及左侧全局全屏工作台）激活并展示指定 `.xmind` 文件 |
| `create_mind_map` | 根据单画布或多画布 JSON 结构创建标准 `.xmind` 思维导图（同时兼容新版与 Xmind 8） |
| `read_xmind_file` | 解析 `.xmind` 文件全部画布、节点 ID、标题、备注、标签与统计信息 |
| `update_mind_map` | 按节点 ID 或路径（如 `"第一章 > 研究方法"`）局部增删改节点与备注标签，无需重写整棵树 |
| `analyze_mind_map` | 分析节点分布、分支均衡度、过密节点并输出中/英文结构优化建议 |
| `convert_to_xmind` | 将 Markdown、TXT、HTML、Word (`.docx`)、Excel (`.xlsx`)、CSV/TSV 转换为 `.xmind` |
| `export_xmind` | 将 `.xmind` 导图逆向导出为 Markdown 大纲、Mermaid `mindmap` 代码或干净 JSON |
| `list_xmind_files` | 按目录、深度与关键字检索 `.xmind` 文件 |
| `translate_xmind_titles` | 批量翻译 `.xmind` 各级节点标题并输出新文件 |

## 侧边栏快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `双击节点` / `F2` | 在画布节点上直接原位编辑标题 |
| `↑` `↓` `←` `→` | 在同级、父级与子级节点之间键盘导航 |
| `Tab` | 为选中节点新增子主题 |
| `Enter` | 为选中节点新增同级主题 |
| `Delete` / `Backspace` | 删除选中节点 |
| `0` | 画布自动缩放适应窗口大小 |
| `Ctrl/⌘ + Z` | 撤销上一步修改（最高 35 步） |
| `Ctrl/⌘ + S` | 保存修改回 `.xmind` 文件 |

## 自动化测试

```bash
node test/run_tests.mjs
```

## 开源许可

[MIT](./LICENSE)
