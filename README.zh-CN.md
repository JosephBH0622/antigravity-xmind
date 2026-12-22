<div align="center">

<img src="./assets/logo.svg" width="84" height="84" alt="Antigravity Xmind 插件图标" />

# Antigravity Xmind 思维导图插件

**面向 Google Antigravity 的零依赖内置侧边栏 Xmind 可视化编辑器与全功能 MCP 服务端**

[![最新版本](https://img.shields.io/github/v/release/JosephBH0622/antigravity-xmind?style=flat-square&label=Release&color=FF5F38)](https://github.com/JosephBH0622/antigravity-xmind/releases)
[![CI 状态](https://img.shields.io/github/actions/workflow/status/JosephBH0622/antigravity-xmind/ci.yml?branch=main&style=flat-square&label=CI&color=16A34A)](https://github.com/JosephBH0622/antigravity-xmind/actions/workflows/ci.yml)
[![零外部依赖](https://img.shields.io/badge/Dependencies-Zero-2563EB?style=flat-square)](#architecture)
[![跨平台支持](https://img.shields.io/badge/Platform-macOS%20%7C%20Linux%20%7C%20Windows-475569?style=flat-square)](#quick-start)
[![中英双语](https://img.shields.io/badge/Bilingual-EN%20%7C%20%E4%B8%AD%E6%96%87-7C3AED?style=flat-square)](#highlights)
[![开源协议: MIT](https://img.shields.io/badge/License-MIT-0D9488?style=flat-square)](./LICENSE)

[English](./README.md) · **简体中文**

[核心亮点](#highlights) · [一键安装](#quick-start) · [系统架构](#architecture) · [多格式互转](#formats) · [MCP 工具集](#mcp-tools) · [快捷键](#shortcuts) · [安全与测试](#testing)

</div>

<br />

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/preview-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/preview-light.svg" />
    <img alt="Antigravity Xmind 侧边栏可视化查看器与 MCP 工具集预览" src="./assets/preview-light.svg" width="100%" />
  </picture>
</p>

---

<a id="highlights"></a>

## 核心亮点

<table>
  <tr>
    <td width="100%" valign="top">
      <p></p>
      <p><strong>⚡ 对话胶囊一键直达侧边栏（<code>sidecar://</code>）</strong></p>
      <p>每次创建、局部修改、格式转换或读取 <code>.xmind</code> 导图后，AI 回复均会自动附上可点击的 <code>[🧠 导图.xmind](sidecar://xmind/xmind_viewer/ui.html)</code> 胶囊按钮。点击即可直接在右侧边栏（或左侧全屏工作台）渲染导图，支持按对话 ID 独立记忆文件并实时热同步磁盘修改。</p>
      <p></p>
    </td>
  </tr>
  <tr>
    <td width="100%" valign="top">
      <p></p>
      <p><strong>🌐 中英双语画布原位编辑与 AI 协同</strong></p>
      <p>顶栏一键切换 <code>EN / 中文</code> 界面并自动跟随深色/浅色主题。内置<b>左右平衡导图</b>、<b>右侧逻辑图</b>、<b>层级大纲</b>三种视图，支持折叠分支搜索跳转（<code>1/N</code>）、双击原位改名、导出高清矢量 <code>SVG</code>，以及<b>引用到对话</b>与 <b>AI 扩展节点</b>。</p>
      <p></p>
    </td>
  </tr>
  <tr>
    <td width="100%" valign="top">
      <p></p>
      <p><strong>🛡️ Xmind 桌面端无损往返兼容</strong></p>
      <p>纯 Node 自研 ZIP 与双格式编解码引擎同时支持现代 Xmind（<code>content.json</code>）与经典 Xmind 8（<code>content.xml</code>）。在侧边栏保存或通过 <code>update_mind_map</code> 局部修改时，<b>完整保留原文件中的附件资源（<code>resources/*</code>）、主题样式、图标标记、关联连线与自由主题</b>。</p>
      <p></p>
    </td>
  </tr>
  <tr>
    <td width="100%" valign="top">
      <p></p>
      <p><strong>🧩 零外部依赖 · 9 项 MCP 工具 · 7 种导入格式</strong></p>
      <p>100% 基于 Antigravity 内置 Node 运行时（<code>node:zlib</code>）构建，在 <b>macOS、Linux、Windows</b> 上无需安装 Python、<code>uv</code> 或执行 <code>npm install</code>。支持将 <code>.md</code>、<code>.docx</code>、<code>.xlsx</code>、<code>.csv</code>、<code>.tsv</code>、<code>.html</code>、<code>.txt</code> 一键转换为 <code>.xmind</code>。</p>
      <p></p>
    </td>
  </tr>
</table>

---

<a id="quick-start"></a>

## 一键安装

直接克隆至 Antigravity 全局插件目录即可开箱使用，**无需编译、无需安装任何第三方依赖**：

**macOS / Linux**

```bash
git clone https://github.com/JosephBH0622/antigravity-xmind.git ~/.gemini/config/plugins/xmind
```

**Windows (PowerShell)**

```powershell
git clone https://github.com/JosephBH0622/antigravity-xmind.git "$env:USERPROFILE\.gemini\config\plugins\xmind"
```

> [!TIP]
> **即装即用自动发现：** 克隆完成后，Antigravity 会自动加载 `xmind_mcp` 服务端、`xmind/xmind_viewer` 右侧边栏与全局视图、`xmind` 专属技能以及 `sidecar://` 双语响应规则。你可以直接在对话中试试：
> - *“帮我梳理一份大模型 RAG 系统架构思维导图，并在侧边栏打开。”*
> - *“把工作区里的 `./docs/项目规划.md` 转换成 `.xmind` 思维导图。”*
> - *“分析 `./研究方案.xmind` 的分支结构均衡度，并在『实验设计』下补充消融实验子节点。”*

---

<a id="architecture"></a>

## 系统架构

```mermaid
flowchart LR
    Chat["Antigravity 对话智能体"] -->|"JSON-RPC 2.0 (STDIO)"| MCP["xmind_mcp 服务端 (9 项工具)"]
    Chat -.->|"点击 sidecar:// 胶囊"| UI["Xmind Viewer 侧边栏与全屏画布"]
    MCP --> Core["零依赖核心引擎 (lib/)"]
    Core -->|"CRC-32 校验 + 原子写入"| File[(".xmind 归档文件 (JSON & XML)")]
    Core <-->|"按对话隔离同步"| State[("viewer_state.json")]
    State <-->|"mtime 与版本号监听"| Sidecar["Sidecar 宿主进程 (main.mjs)"]
    Sidecar <-->|"双向 RPC 通信"| UI
    UI -.->|"引用到对话 / AI 扩展节点"| Chat
```

<details>
<summary><b>📂 项目目录结构说明</b></summary>

<br />

```text
xmind/
├── plugin.json                        # Antigravity 插件清单与推荐提示词配置
├── mcp_config.json                    # 跨平台纯 Node STDIO MCP 服务配置
├── assets/
│   ├── logo.svg                       # 插件高清矢量图标
│   ├── preview-dark.svg               # GitHub 深色模式自适应产品界面预览图
│   └── preview-light.svg              # GitHub 浅色模式自适应产品界面预览图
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

## 多格式互转矩阵

| 转&#8288;换&#8288;方&#8288;向 | 支&#8288;持&#8288;格&#8288;式 | 层级解析与元数据映射机制 |
| :--- | :--- | :--- |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **Markdown** (`.md`, `.markdown`) | 自动剥离 YAML Frontmatter；精准解析 `#`–`######` 多级标题、嵌套无序/有序列表以及多 `#` 顶层章节文档。 |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **Word&nbsp;文&#8288;档** (`.docx`) | 纯 Node 解析 OOXML 结构，按 `Heading 1–6` 标题样式与大纲级别生成层级树，并将正文段落归入对应主题。 |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **Excel&nbsp;表&#8288;格** (`.xlsx`) | 支持多工作表（每个 Sheet 自动映射为独立 Xmind 画布），按从左至右的列层级自动聚类合并公共前缀分支。 |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **CSV&nbsp;/&nbsp;TSV** (`.csv`, `.tsv`) | 支持带引号转义字段的标准表格解析，按多列层级关系自动构建树状主题。 |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **HTML&nbsp;与&#8288;纯&#8288;文&#8288;本** (`.html`, `.txt`) | 解析网页 `<h1>`–`<h6>` 与嵌套 `<ul>`/`<ol>` 列表，或按 Tab / 空格缩进解析纯文本大纲。 |
| **导&#8288;出&nbsp;←&nbsp;`.xmind`** | **MD&nbsp;/&nbsp;Mermaid&nbsp;/&nbsp;JSON&nbsp;/&nbsp;SVG** | 通过 `export_xmind` 逆向导出整洁 Markdown 大纲、Mermaid `mindmap` 语法或结构化 JSON；侧边栏顶栏支持一键导出高清矢量 `SVG`。 |

---

<a id="mcp-tools"></a>

## MCP 工具全集（`xmind_mcp`）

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
<summary><b>🧪 进阶示例：<code>update_mind_map</code> 局部增量更新 JSON 与常用指令</b></summary>

<br />

**常用自然语言指令示例：**

- `“读取 ./产品路线图.xmind，诊断各分支是否均衡，并帮我把过密的节点拆分为子模块。”`
- `“把 ./会议纪要.docx 转换为 Xmind 思维导图，并在侧边栏打开。”`
- `“将 ./architecture.xmind 所有节点翻译为简体中文，另存为 ./architecture.zh.xmind。”`

**按路径精准增量修改（`update_mind_map` 参数示例）：**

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

## 侧边栏交互与快捷键

| 快捷键&#8288; / &#8288;手势 | 功能说明 |
| :--- | :--- |
| `双击节点` / `F2` | 在画布节点上直接开启原位编辑框修改标题，`Enter` 确认生效、`Esc` 取消还原 |
| `↑` `↓` `←` `→` | 按空间左右侧与层级父子逻辑，在父节点、子节点与同级分支间丝滑键盘导航 |
| `Tab` | 为当前选中节点新增子主题（自动展开折叠分支并立即进入原位标题输入状态） |
| `Enter` | 在当前选中节点旁新增同级主题（中心根节点下自动降级为新增一级主分支） |
| `Delete` / `Backspace` | 安全删除当前选中的节点及其子分支（中心根节点受保护不可误删） |
| `Space` / `点击数字徽章` | 一键折叠或展开当前节点的下级子分支，并在节点尾部显示折叠子节点数量胶囊 |
| `滚轮缩放` / `拖拽画布` | 以鼠标光标所在位置为中心平滑无级缩放（`22%` – `280%`）及画布自由拖拽平移 |
| `0` | 一键自适应计算整张思维导图边界，自动缩放并居中对齐至侧边栏可视窗口 |
| `Ctrl/⌘ + Z` | 多步撤销结构、重命名与增删编辑操作（单次会话最高保留 35 步完整历史快照） |
| `Ctrl/⌘ + S` | 原子无损保存当前所有画布修改回本地 `.xmind` 文件，并保留原桌面端附件与样式 |

---

<a id="testing"></a>

## 安全加固与自动化测试

核心编解码器与侧边栏前端针对异常压缩包与跨平台边界场景进行了系统性安全加固，并通过 GitHub Actions 在 **Ubuntu、macOS、Windows** 三大系统持续集成验证：

- **归档完整性与防炸弹保护**：内置 IEEE 802.3 CRC-32 校验、路径穿越拦截（Zip-Slip 防护）、压缩炸弹文件数与解压体积上限保护（`2,500` 条目 / `80 MB`）、原型链污染防护以及 250 层显式栈迭代深度保护。
- **XSS 与超链接白名单过滤**：严格执行 `sanitizeHref` 协议白名单（仅允许 `http:`、`https:`、`mailto:` 及导图内跨画布跳转 `xmind:#topicId`），彻底阻断 `javascript:` / `data:` 注入。
- **跨平台原子落盘**：采用兼容 Windows 文件锁的临时文件原子替换写入机制（`atomicWriteFileSync`），杜绝并发读写导致 `.xmind` 损坏。

在本地运行完整 11 项回归与对抗测试套件：

```bash
node test/run_tests.mjs
```

---

## 开源许可

本项目基于 [MIT License](./LICENSE) 开源许可发布，由 [Joseph_OY](https://github.com/JosephBH0622) 设计与维护。
