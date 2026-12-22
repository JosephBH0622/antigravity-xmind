<a id="top"></a>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/hero-zh-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/hero-zh-light.svg" />
    <img alt="Antigravity Xmind — 零依赖内置侧边栏 Xmind 思维导图可视化编辑器与 MCP 服务端" src="./assets/hero-zh-light.svg" width="100%" />
  </picture>
</p>

<div align="center">

[![Release](https://img.shields.io/github/v/release/JosephBH0622/antigravity-xmind?style=flat-square&logo=github&logoColor=white&label=Release&labelColor=1e293b&color=ff5f38)](https://github.com/JosephBH0622/antigravity-xmind/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/JosephBH0622/antigravity-xmind/ci.yml?branch=main&style=flat-square&logo=githubactions&logoColor=white&label=CI&labelColor=1e293b&color=10b981)](https://github.com/JosephBH0622/antigravity-xmind/actions/workflows/ci.yml)
[![Zero Deps](https://img.shields.io/badge/Deps-Zero-2563eb?style=flat-square&logo=nodedotjs&logoColor=white&labelColor=1e293b)](#architecture)
[![Platform](https://img.shields.io/badge/OS-macOS_%7C_Linux_%7C_Win-475569?style=flat-square&labelColor=1e293b)](#quick-start)
[![Bilingual](https://img.shields.io/badge/i18n-EN_%7C_%E4%B8%AD%E6%96%87-7c3aed?style=flat-square&labelColor=1e293b)](#highlights)
[![License: MIT](https://img.shields.io/badge/License-MIT-0d9488?style=flat-square&labelColor=1e293b)](./LICENSE)

[English](./README.md) · **简体中文**

[核心亮点](#highlights) · [一键安装](#quick-start) · [系统架构](#architecture) · [多格式互转](#formats) · [MCP 工具集](#mcp-tools) · [快捷键](#shortcuts) · [安全与测试](#testing)

</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/preview-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/preview-light.svg" />
    <img alt="Antigravity Xmind 侧边栏可视化查看器与对话胶囊联动界面预览" src="./assets/preview-light.svg" width="100%" />
  </picture>
</p>

---

<a id="highlights"></a>

## ✨ 核心亮点

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/features-zh-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/features-zh-light.svg" />
    <img alt="Antigravity Xmind 四大核心能力：对话胶囊直达侧边栏、中英双语原位画布编辑器、Xmind 桌面端无损往返兼容、零外部依赖 9 项 MCP 工具与 7 种格式导入" src="./assets/features-zh-light.svg" width="100%" />
  </picture>
</p>

---

<a id="quick-start"></a>

## 🚀 一键安装

直接克隆至 Antigravity 全局插件目录即可开箱即用——**无需编译、无需安装 Python / `uv`、无需执行 `npm install`**：

**macOS / Linux**

```bash
git clone https://github.com/JosephBH0622/antigravity-xmind.git ~/.gemini/config/plugins/xmind
```

**Windows (PowerShell)**

```powershell
git clone https://github.com/JosephBH0622/antigravity-xmind.git "$env:USERPROFILE\.gemini\config\plugins\xmind"
```

> [!TIP]
> **零配置自动发现：** 克隆完成后，Antigravity 会自动注册 `xmind_mcp` 服务端、`xmind/xmind_viewer` 右侧边栏与全局全屏视图、`xmind` 专属技能以及 `sidecar://` 双语响应规则。

### 开箱提示词示例

| 常见场景 | 对话指令示例 |
| :--- | :--- |
| **从零构建并预览** | `“帮我梳理一份大模型 RAG 系统多画布架构思维导图，并在右侧边栏打开。”` |
| **文档一键转导图** | `“把工作区里的 ./docs/项目规划.md（或 报告.docx / 指标.xlsx）转换成 Xmind 导图。”` |
| **结构诊断与重构** | `“分析 ./研究方案.xmind 的分支均衡度，并把过密节点拆分为清晰的子模块。”` |
| **多语言导图翻译** | `“把 ./architecture.xmind 所有节点翻译为简体中文，另存为 ./architecture.zh.xmind。”` |

---

<a id="architecture"></a>

## 🏗️ 系统架构与数据流

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/architecture-zh-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/architecture-zh-light.svg" />
    <img alt="Antigravity Xmind 零依赖端到端双向协同架构流程图" src="./assets/architecture-zh-light.svg" width="100%" />
  </picture>
</p>

<details>
<summary><b>📂 项目目录结构说明</b></summary>

<br />

```text
xmind/
├── plugin.json                        # Antigravity 插件清单与推荐提示词配置
├── mcp_config.json                    # 跨平台纯 Node STDIO MCP 服务配置
├── assets/                            # 深浅色自适应矢量图标、头图、特性卡片与架构图
│   ├── logo.svg
│   ├── hero-{en,zh}-{light,dark}.svg
│   ├── preview-{light,dark}.svg
│   ├── features-{en,zh}-{light,dark}.svg
│   └── architecture-{en,zh}-{light,dark}.svg
├── bin/
│   └── mcp_server.mjs                 # JSON-RPC 2.0 MCP 服务端与 MCP App 桥接层
├── lib/
│   ├── xmind_codec.mjs                # 安全加固 ZIP 与 content.json / content.xml 编解码器
│   ├── converters.mjs                 # MD / TXT / HTML / DOCX / XLSX / CSV / TSV ↔ Xmind 转换器
│   ├── analyzer.mjs                   # 中英双语结构诊断分析器与路径增量修改引擎
│   └── state_store.mjs                # 按对话隔离与磁盘实时监听的原子状态存储
├── sidecars/xmind_viewer/
│   ├── sidecar.json                   # 右侧边栏与全局全屏工作台注册清单
│   ├── main.mjs                       # Sidecar 后端（RPC 读写、原生文件选择、热同步）
│   └── ui.html                        # 中英双语交互式思维导图画布查看与编辑器
├── ui/
│   └── viewer.html                    # 内置 MCP App 视图入口
├── rules/
│   └── AGENTS.md                      # 自动输出 sidecar:// 胶囊与中英双语自适应规则
├── skills/xmind/
│   └── SKILL.md                       # 智能体工作流规范与工具编排指南
└── test/
    └── run_tests.mjs                  # 覆盖 11 大测试套件的回归与安全对抗测试集
```

</details>

---

<a id="formats"></a>

## 🔄 多格式互转矩阵

| 转&#8288;换&#8288;方&#8288;向 | 支&#8288;持&#8288;格&#8288;式 | 层级解析与元数据映射机制 |
| :--- | :--- | :--- |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **Markdown** (`.md`) | 自动剥离 YAML Frontmatter；精准解析 `#`–`######` 多级标题、嵌套无序/有序列表以及多 `#` 顶层章节文档。 |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **Word&nbsp;文&#8288;档** (`.docx`) | 纯 Node 解析 OOXML 结构，按 `Heading 1–6` 标题样式与大纲级别生成层级树，并将正文段落归入对应主题。 |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **Excel&nbsp;表&#8288;格** (`.xlsx`) | 支持多工作表（每个 Sheet 自动映射为独立 Xmind 画布），按从左至右的列层级自动聚类合并公共前缀分支。 |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **CSV&nbsp;/&nbsp;TSV** (`.csv`, `.tsv`) | 支持带引号转义字段的标准表格解析，按多列层级关系自动构建树状主题。 |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **HTML&nbsp;/&nbsp;TXT** (`.html`, `.txt`) | 解析网页 `<h1>`–`<h6>` 与嵌套 `<ul>`/`<ol>` 列表，或按 Tab / 空格缩进解析纯文本大纲。 |
| **导&#8288;出&nbsp;←&nbsp;`.xmind`** | **MD&nbsp;/&nbsp;Mermaid&nbsp;/&nbsp;JSON&nbsp;/&nbsp;SVG** | 通过 `export_xmind` 逆向导出整洁 Markdown 大纲、Mermaid `mindmap` 语法或结构化 JSON；侧边栏顶栏支持一键导出高清矢量 `SVG`。 |

---

<a id="mcp-tools"></a>

## 🛠️ MCP 工具全集（`xmind_mcp`）

| 工&#8288;具&#8288;名&#8288;称 | 核&#8288;心&#8288;用&#8288;途 | 功能细节 |
| :--- | :--- | :--- |
| `open_xmind_viewer` | 侧&#8288;边&#8288;栏&#8288;打&#8288;开&#8288;导&#8288;图 | 将指定 `.xmind` 注册为当前对话的激活导图，并立即唤醒右侧边栏（及全局全屏）查看器。 |
| `create_mind_map` | 创&#8288;建&#8288;全&#8288;新&#8288;导&#8288;图 | 根据单画布或多画布 JSON 结构生成 `.xmind` 文件（同时写入新版 JSON 与 Xmind 8 XML），支持备注、标签、标记与链接。 |
| `read_xmind_file` | 解&#8288;析&#8288;读&#8288;取&#8288;导&#8288;图 | 解析新版或旧版 `.xmind` 全部画布、节点 ID、层级统计、备注与标签，支持 `max_depth` 按需截断大导图。 |
| `update_mind_map` | 局&#8288;部&#8288;增&#8288;量&#8288;修&#8288;改 | 按节点 `target_id` 或路径 `target_path` 执行 `add_child`、`add_sibling`、`rename`、`set_notes`、`set_labels`、`delete`，无需重写整张导图。 |
| `analyze_mind_map` | 双&#8288;语&#8288;结&#8288;构&#8288;诊&#8288;断 | 统计层级深度分布、分支失衡率、过载节点与孤立叶子，自动生成中文或英文（`zh` / `en` / `auto`）结构优化建议。 |
| `convert_to_xmind` | 7&nbsp;格&#8288;式&#8288;一&#8288;键&#8288;导&#8288;入 | 将 `.md`、`.txt`、`.html`、`.docx`、`.xlsx`、`.csv`、`.tsv` 文档直接转换为 `.xmind` 并同步至侧边栏。 |
| `export_xmind` | 逆&#8288;向&#8288;多&#8288;格&#8288;式&#8288;导&#8288;出 | 将 `.xmind` 导出为 `markdown` 大纲、`mermaid`（`mindmap` 代码）或干净 `json`，可直接落盘保存。 |
| `list_xmind_files` | 工&#8288;作&#8288;区&#8288;导&#8288;图&#8288;检&#8288;索 | 防符号链接死循环、深度可控的 `.xmind` 目录扫描器，支持按文件名关键字快速过滤。 |
| `translate_xmind_titles` | 多&#8288;语&#8288;言&#8288;导&#8288;图&#8288;克&#8288;隆 | 按词典映射批量翻译整张 `.xmind` 所有画布节点标题（可选含备注），输出全新双语/译文导图文件。 |

<details>
<summary><b>🧪 进阶示例：<code>update_mind_map</code> 按路径精准局部增量修改 JSON</b></summary>

<br />

```json
{
  "file_path": "/path/to/workspace/System_Architecture.xmind",
  "sheet_index": 0,
  "operations": [
    {
      "action": "add_child",
      "target_path": ["侧边栏交互", "热同步"],
      "topic": {
        "title": "磁盘 mtime 与对话版本号双通道监听",
        "labels": ["v2.0"],
        "notes": "外部 Xmind 桌面端或 MCP 工具修改文件后，侧边栏自动无感刷新。"
      }
    },
    {
      "action": "set_labels",
      "target_path": "9 MCP Tools",
      "labels": ["STDIO", "零依赖"]
    }
  ]
}
```

</details>

---

<a id="shortcuts"></a>

## ⌨️ 画布交互与快捷键

| 快&#8288;捷&#8288;键&nbsp;/&nbsp;手&#8288;势 | 功能说明 |
| :--- | :--- |
| <kbd>双击</kbd>&nbsp;/&nbsp;<kbd>F2</kbd> | 在画布节点上直接开启原位编辑框修改标题，<kbd>Enter</kbd> 确认生效、<kbd>Esc</kbd> 取消还原 |
| <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | 按空间左右侧与层级父子逻辑，在父节点、子节点与同级分支间丝滑键盘导航 |
| <kbd>Tab</kbd> | 为当前选中节点新增子主题（自动展开折叠分支并立即进入原位标题输入状态） |
| <kbd>Enter</kbd> | 在当前选中节点旁新增同级主题（中心根节点下自动降级为新增一级主分支） |
| <kbd>Delete</kbd>&nbsp;/&nbsp;<kbd>Backspace</kbd> | 安全删除当前选中的节点及其子分支（中心根节点受保护不可误删） |
| <kbd>Space</kbd>&nbsp;/&nbsp;`+N`&nbsp;徽&#8288;章 | 一键折叠或展开当前节点的下级子分支，并在节点尾部显示折叠子节点数量胶囊 |
| <kbd>滚轮</kbd>&nbsp;/&nbsp;<kbd>拖拽</kbd> | 以鼠标光标所在位置为中心平滑无级缩放（`22%` – `280%`）及画布自由拖拽平移 |
| <kbd>0</kbd> | 一键自适应计算整张思维导图边界，自动缩放并居中对齐至侧边栏可视窗口 |
| <kbd>Ctrl/⌘</kbd> + <kbd>Z</kbd> | 多步撤销结构、重命名与增删编辑操作（单次会话最高保留 35 步完整历史快照） |
| <kbd>Ctrl/⌘</kbd> + <kbd>S</kbd> | 原子无损保存当前所有画布修改回本地 `.xmind` 文件，完整保留原桌面端附件资源、主题样式与图标标记 |

---

<a id="testing"></a>

## 🛡️ 安全加固与持续集成验证

核心编解码器与侧边栏前端针对异常压缩包与跨平台边界场景进行了系统性安全加固，并通过 GitHub Actions 在 **Ubuntu、macOS、Windows** 三大系统持续集成验证：

- **归档完整性与防炸弹保护**：内置 IEEE 802.3 CRC-32 校验、路径穿越拦截（Zip-Slip 防护）、压缩炸弹条目数与解压体积上限保护（`2,500` 条目 / `80 MB`）、原型链污染防护以及 250 层显式栈迭代深度保护。
- **XSS 与超链接白名单过滤**：严格执行 `sanitizeHref` 协议白名单（仅允许 `http:`、`https:`、`mailto:` 及导图内跨画布跳转 `xmind:#topicId`），彻底阻断 `javascript:` / `data:` 注入。
- **跨平台原子落盘**：采用兼容 Windows 文件锁的临时文件原子替换写入机制（`atomicWriteFileSync`），杜绝并发读写导致 `.xmind` 损坏。

```bash
node test/run_tests.mjs
```

---

<div align="center">

基于 [MIT License](./LICENSE) 开源许可发布 · 由 [Joseph_OY](https://github.com/JosephBH0622) 设计与维护 · [↑ 返回顶部](#top)

</div>
