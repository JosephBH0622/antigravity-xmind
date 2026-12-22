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

[核心亮点](#highlights) · [一键安装](#quick-start) · [系统架构](#architecture) · [多格式互转](#formats) · [MCP 工具集](#mcp-tools) · [四大领域技能](#domain-skills) · [快捷键](#shortcuts) · [安全与测试](#testing)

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
    <img alt="Antigravity Xmind 四大核心能力：对话胶囊直达侧边栏、高阶拖拽与源码跳转画布编辑器、多模态内嵌读图与无损往返兼容、零外部依赖 10 项 MCP 工具与 4 大专业领域技能包" src="./assets/features-zh-light.svg" width="100%" />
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
> **零配置自动发现：** 克隆完成后，Antigravity 会自动注册 10 项工具的 `xmind_mcp` 服务端、`xmind/xmind_viewer` 右侧边栏与全局全屏视图、4 大内置专业技能包（核心编排 + 代码架构逆向 + QA 测试用例设计 + 学术文献综述）以及 `sidecar://` 双语响应规则。

### 开箱提示词示例

| 常见场景 | 对话指令示例 |
| :--- | :--- |
| **代码库逆向架构图（带源码行号跳转）** | `“逆向梳理当前仓库的核心架构与调用链，生成带 </> 源码文件行号跳转和跨模块关联线的多画布 Xmind 导图并在侧边栏打开。”` |
| **PRD 生成测试用例 + 导出禅道/Jira Excel** | `“根据 ./docs/支付PRD.md 设计 P0–P3 全覆盖 Xmind 测试用例导图，并同步导出一份标准测试用例 .xlsx 表格。”` |
| **多模态读取含内嵌配图的 `.xmind`** | `“读取 ./notes/多模态论文笔记.xmind（包括节点里粘贴的架构截图与实验表），提炼各方案优劣对比。”` |
| **多格式互转、重构与多语翻译** | `“把 ./报告.docx 转为 Xmind 导图，将过密分支迁移归类，并翻译一份英文版导图。”` |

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
├── plugin.json                        # Antigravity 插件清单（v2.1.0）与推荐提示词配置
├── mcp_config.json                    # 跨平台纯 Node STDIO MCP 服务配置
├── assets/                            # 深浅色自适应矢量图标、头图、特性卡片与架构图
│   ├── logo.svg
│   ├── hero-{en,zh}-{light,dark}.svg
│   ├── preview-{light,dark}.svg
│   ├── features-{en,zh}-{light,dark}.svg
│   └── architecture-{en,zh}-{light,dark}.svg
├── bin/
│   └── mcp_server.mjs                 # 10 项工具 JSON-RPC 2.0 MCP 服务端与 MCP App 桥接层
├── lib/
│   ├── xmind_codec.mjs                # 安全加固 ZIP、JSON/XML 双引擎与多模态内嵌图片提取器
│   ├── converters.mjs                 # 7 格式导入 + MD / Mermaid / JSON / 双模式 XLSX 导出器
│   ├── analyzer.mjs                   # 双语结构诊断、子树移动/重排与关联线/外框/概要增量引擎
│   └── state_store.mjs                # 按对话隔离与磁盘实时监听的原子状态存储
├── sidecars/xmind_viewer/
│   ├── sidecar.json                   # 右侧边栏与全局全屏工作台注册清单
│   ├── main.mjs                       # Sidecar 后端（RPC 读写、Excel 导出、热同步）
│   └── ui.html                        # 交互画布（拖拽移子树、图标切换、</> 源码跳转、PNG/XLSX）
├── ui/
│   └── viewer.html                    # 内置 MCP App 视图入口
├── rules/
│   └── AGENTS.md                      # 自动输出 sidecar:// 胶囊与中英双语自适应规则
├── skills/
│   ├── xmind/SKILL.md                 # 核心 10 工具编排规范与数据结构指南
│   ├── xmind-codebase-architect/SKILL.md  # 代码库逆向架构图、调用链与源码行号直跳技能
│   ├── xmind-qa-testcases/SKILL.md    # 6 维 MECE 测试用例设计与禅道/Jira/PingCode Excel 导出技能
│   └── xmind-paper-synthesis/SKILL.md # 学术论文精读、多文献流派综述与多模态配图解析技能
└── test/
    └── run_tests.mjs                  # 覆盖 16 大测试套件的回归与安全对抗测试集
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
| **导&#8288;出&nbsp;←&nbsp;`.xmind`** | **QA&nbsp;测&#8288;试&#8288;用&#8288;例&nbsp;Excel** (`.xlsx`) | `testcase_xlsx` 智能提取 `TC-001` 编号、功能模块、测试场景、用例标题、`P0–P3` 优先级（自动识别图标/标签）、前置条件、操作步骤与预期结果，直接适配**禅道 / Jira / TestRail / PingCode**。 |
| **导&#8288;出&nbsp;←&nbsp;`.xmind`** | **多&#8288;级&#8288;层&#8288;级&nbsp;Excel** (`.xlsx`) | `xlsx` 纯 Node 生成带深色表头与优先级高亮样式的多工作表 OOXML 表格（`1 级主题..N 级主题`、标记、标签、链接、备注）。 |
| **导&#8288;出&nbsp;←&nbsp;`.xmind`** | **PNG&nbsp;/&nbsp;SVG&nbsp;/&nbsp;MD&nbsp;/&nbsp;Mermaid&nbsp;/&nbsp;JSON** | 侧边栏顶栏支持一键导出 **2× 视网膜高清 `PNG`** 与矢量 **`SVG`**；`export_xmind` 支持导出 Markdown、Mermaid `mindmap` 与 JSON。 |
| **视&#8288;觉&nbsp;←&nbsp;`.xmind`** | **多&#8288;模&#8288;态&#8288;内&#8288;嵌&#8288;图&#8288;片** (`resources/*`) | `extract_xmind_images` 无损提取导图内嵌 PNG/JPEG/WebP/GIF 图片并绑定 `topic_path` 节点路径，直通大模型多模态视觉。 |

---

<a id="mcp-tools"></a>

## 🛠️ MCP 工具全集（`xmind_mcp` 共 10 项）

| 工&#8288;具&#8288;名&#8288;称 | 核&#8288;心&#8288;用&#8288;途 | 功能细节 |
| :--- | :--- | :--- |
| `open_xmind_viewer` | 侧&#8288;边&#8288;栏&#8288;打&#8288;开&#8288;导&#8288;图 | 将指定 `.xmind` 注册为当前对话的激活导图，并立即唤醒右侧边栏（及全局全屏）查看器。 |
| `create_mind_map` | 创&#8288;建&#8288;全&#8288;新&#8288;导&#8288;图 | 生成单画布或多画布 `.xmind` 文件（同时写入新版 JSON 与 Xmind 8 XML），支持图标标记、`code_file`+`code_line` 源码行号链接、关联线、外框与概要。 |
| `read_xmind_file` | 解&#8288;析&#8288;读&#8288;取&#8288;导&#8288;图 | 解析新版或旧版 `.xmind` 全部画布、节点 ID、图标标记、超链接、图片引用、关联线、外框与概要，支持 `max_depth` 分层按需读取超大导图。 |
| `extract_xmind_images` | 多&#8288;模&#8288;态&#8288;内&#8288;嵌&#8288;读&#8288;图 | 提取 `.xmind` 包内 `resources/*` 内嵌配图/截图，建立图片与所属节点路径映射，可选落盘并直接返回原生 MCP 多模态 `image` 视觉块。 |
| `update_mind_map` | 局&#8288;部&#8288;编&#8288;辑&#8288;与&#8288;迁&#8288;移 | 按 ID 或路径执行 `add_child`、`add_sibling`、`rename`、`set_notes`、`set_labels`、`set_markers`、`set_href`、`move`（带防环校验的子树跨分支迁移）、`reorder`（同级排序）、`add_relationship`/`remove_relationship`、`add_boundary`/`clear_boundaries`、`add_summary`/`clear_summaries`、`delete`。 |
| `analyze_mind_map` | 双&#8288;语&#8288;结&#8288;构&#8288;诊&#8288;断 | 统计深度分布、分支失衡率、过载节点及标记/图片/代码链接/关联线数量，生成中英双语（`zh` / `en` / `auto`）结构优化建议。 |
| `convert_to_xmind` | 7&nbsp;格&#8288;式&#8288;一&#8288;键&#8288;导&#8288;入 | 将 `.md`、`.txt`、`.html`、`.docx`、`.xlsx`、`.csv`、`.tsv` 文档直接转换为 `.xmind` 并同步至侧边栏。 |
| `export_xmind` | 5&nbsp;格&#8288;式&#8288;逆&#8288;向&#8288;导&#8288;出 | 将 `.xmind` 导出为 `markdown`、`mermaid`（`mindmap`）、`json`、`xlsx`（多级层级表）或 `testcase_xlsx`（标准 QA 测试用例表）。 |
| `list_xmind_files` | 工&#8288;作&#8288;区&#8288;导&#8288;图&#8288;检&#8288;索 | 防符号链接死循环、深度可控的 `.xmind` 目录扫描器，支持按文件名关键字快速过滤。 |
| `translate_xmind_titles` | 多&#8288;语&#8288;言&#8288;并&#8288;发&#8288;翻&#8288;译 | 6 协程并发翻译整张 `.xmind` 所有画布节点标题至目标语言（如 `zh-CN`、`en`、`ja`），无损保留全部结构与样式元数据。 |

<details>
<summary><b>🧪 进阶示例：<code>update_mind_map</code> 子树跨分支迁移、源码行号绑定、优先级标记与虚线关联</b></summary>

<br />

```json
{
  "file_path": "/path/to/workspace/System_Architecture.xmind",
  "operations_json": "[{\"action\":\"move\",\"target_path\":\"旧版单体 > 鉴权助手\",\"new_parent_path\":\"核心安全层\",\"index\":0},{\"action\":\"set_markers\",\"target_path\":\"核心安全层 > 鉴权助手\",\"markers\":[\"priority-1\",\"task-half\"]},{\"action\":\"set_href\",\"target_path\":\"核心安全层 > 鉴权助手\",\"code_file\":\"/path/to/workspace/src/security/auth.ts\",\"code_line\":88},{\"action\":\"add_relationship\",\"source_path\":\"API 网关\",\"target_path\":\"核心安全层 > 鉴权助手\",\"title\":\"校验 JWT 签名\"},{\"action\":\"add_summary\",\"target_path\":\"核心安全层\",\"start_index\":0,\"end_index\":1,\"title\":\"零信任上线前必审\"}]"
}
```

</details>

---

<a id="domain-skills"></a>

## 🧠 四大内置专业领域技能包

| 技能包名称 | 适用场景与内置专业方法论 |
| :--- | :--- |
| **`xmind`** | 核心 10 工具编排规范、大导图分层读取与 `update_mind_map` 增量修改准则、多模态内嵌读图及 `sidecar://` 侧边栏联动。 |
| **`xmind-codebase-architect`** | **代码库逆向架构与改造影响面分析**：基于真实仓库构建「系统拓扑 / 核心调用链 / 耦合风险面」多画布导图，自动挂载 `</>`（`vscode://file/...`）源码行号跳转徽章、`P1–P4` 风险标记与跨模块虚线关联箭头。 |
| **`xmind-qa-testcases`** | **PRD / 接口 6 维 MECE 测试用例设计**：覆盖正向主流程、等价类边界值、状态机幂等并发、鉴权越权隔离、异常容错降级与兼容性审计，规范标记 `P0–P3` 并一键导出禅道 / Jira / TestRail / PingCode 标准 `.xlsx`。 |
| **`xmind-paper-synthesis`** | **学术论文精读与多文献流派综述**：支持调用 `extract_xmind_images` 多模态直读用户导图中的论文架构图与实验截图，按技术流派演进（配合 `概要` 与 `关联线`）生成高质量文献矩阵导图。 |

---

<a id="shortcuts"></a>

## ⌨️ 画布交互与快捷键

| 快&#8288;捷&#8288;键&nbsp;/&nbsp;手&#8288;势 | 功能说明 |
| :--- | :--- |
| `拖拽节点 → 目标父节点` | 画布上直接按住节点拖拽至新父节点完成**子树跨分支迁移**（内置翠绿落点光环提示与父子循环拦截） |
| <kbd>Alt</kbd> + <kbd>↑</kbd>&nbsp;/&nbsp;<kbd>↓</kbd> | 将当前选中节点在同级兄弟分支中上移或下移（属性栏顶部亦提供 `↑` / `↓` 按钮） |
| 点击 `</>`&nbsp;/&nbsp;`↗` 徽&#8288;章 | 点击 `</>` 徽章**直接跳转至 IDE 对应源码文件与行号**（`vscode://file/...`），或打开网页与导图内跨画布链接 |
| <kbd>双击</kbd>&nbsp;/&nbsp;<kbd>F2</kbd> | 在画布节点上直接开启原位编辑框修改标题，<kbd>Enter</kbd> 确认生效、<kbd>Esc</kbd> 取消还原 |
| <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | 按空间左右侧与层级父子逻辑，在父节点、子节点与同级分支间丝滑键盘导航 |
| <kbd>Tab</kbd>&nbsp;/&nbsp;<kbd>Enter</kbd> | 新增子主题（<kbd>Tab</kbd>）或同级主题（<kbd>Enter</kbd>）并立即进入原位标题输入状态 |
| <kbd>Delete</kbd>&nbsp;/&nbsp;<kbd>Backspace</kbd> | 安全删除选中分支并自动清理关联的悬空虚线箭头（中心根节点受保护不可误删） |
| <kbd>Space</kbd>&nbsp;/&nbsp;`+N`&nbsp;徽&#8288;章 | 一键折叠或展开当前节点的下级子分支，并在节点尾部显示折叠子节点数量胶囊 |
| `PNG`&nbsp;/&nbsp;`SVG`&nbsp;/&nbsp;`Excel ▾` | 顶栏一键导出 **2× 高清 `PNG`**、矢量 **`SVG`**、**多级层级 `.xlsx`** 或 **QA 测试用例 `.xlsx`** |
| <kbd>0</kbd>&nbsp;/&nbsp;`Ctrl+滚轮` | 一键自适应居中缩放至可视窗口（<kbd>0</kbd>）或以光标为中心平滑无级缩放（`15%` – `280%`） |
| <kbd>Ctrl/⌘</kbd> + <kbd>Z</kbd>&nbsp;/&nbsp;<kbd>S</kbd> | 最高 35 步结构快照撤销（<kbd>Ctrl/⌘+Z</kbd>）与无损原子落盘保存（<kbd>Ctrl/⌘+S</kbd>） |

---

<a id="testing"></a>

## 🛡️ 安全加固与持续集成验证

核心编解码器、Excel 导出引擎与侧边栏前端通过 **16 大回归与安全对抗测试套件**，并在 GitHub Actions 的 **Ubuntu、macOS、Windows** 三大系统矩阵上持续验证：

- **归档完整性与防炸弹保护**：内置 IEEE 802.3 CRC-32 校验、路径穿越拦截（覆盖 ZIP 条目与 `xap:resources/*` 图片引用）、压缩炸弹条目数与解压体积上限保护（`2,500` 条目 / `80 MB`）、原型链污染防护以及显式栈深度上限保护。
- **XSS 与超链接白名单过滤**：严格执行 `sanitizeHref` 协议白名单（允许 `http:`、`https:`、`mailto:`、导图内跨画布 `xmind:#topicId` 以及防目录穿越的 `vscode://file/<abs_path>:<line>` 源码跳转链接），彻底阻断 `javascript:`、`data:` 与裸 `file:` 注入。
- **跨平台原子落盘与并发队列**：采用兼容 Windows 文件锁的临时文件原子替换写入机制（`atomicWriteFileSync`）与 STDIO 串行变更队列，杜绝并发工具调用导致 `.xmind` 损坏或丢更新。

```bash
node test/run_tests.mjs
```

---

<div align="center">

基于 [MIT License](./LICENSE) 开源许可发布 · 由 [Joseph_OY](https://github.com/JosephBH0622) 设计与维护 · [↑ 返回顶部](#top)

</div>
