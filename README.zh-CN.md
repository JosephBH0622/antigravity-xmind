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
> **零配置自动发现：** 克隆完成后，Antigravity 会自动注册 12 项工具的 `xmind_mcp` 服务端、`xmind/xmind_viewer` 右侧边栏与全局全屏视图、5 大内置专业技能包（核心编排 + 代码架构逆向 + QA 测试用例设计 + 学术文献综述 + 鱼骨故障根因复盘）以及 `sidecar://` 双语响应规则。

### 开箱提示词示例

| 常见场景 | 对话指令示例 |
| :--- | :--- |
| **代码库逆向架构图（组织图 + 暗黑主题 + 源码直跳）** | `“逆向梳理当前仓库的核心架构与调用链，生成带 </> 源码行号跳转、跨模块关联线和暗黑主题的多画布 Xmind 导图并在侧边栏打开。”` |
| **PRD 双版本 Diff → 六大测试平台套件** | `“对比 PRD_v1.xmind 与 PRD_v2.xmind 的变更差异，更新测试用例导图并同步导出禅道 CSV、MeterSphere .xlsx 与 TestLink XML。”` |
| **线上故障鱼骨根因分析 + 时间轴复盘** | `“根据这段报错堆栈和事故日志生成鱼骨根因分析 + 故障时间轴多画布 Xmind 复盘导图，并导出 tasks_md 改进待办清单。”` |
| **Obsidian / 幕布互转与节点内嵌配图** | `“把 ./vault/架构白板.canvas（或 笔记.opml / 脑图.mm）转为 .xmind，并将 ./diagrams/拓扑图.png 直接内嵌到网关节点。”` |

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
├── plugin.json                        # Antigravity 插件清单（v2.2.1）与推荐提示词配置
├── mcp_config.json                    # 跨平台纯 Node STDIO MCP 服务配置
├── assets/                            # 深浅色自适应矢量图标、头图、特性卡片与架构图
│   ├── logo.svg
│   ├── hero-{en,zh}-{light,dark}.svg
│   ├── preview-{light,dark}.svg
│   ├── features-{en,zh}-{light,dark}.svg
│   └── architecture-{en,zh}-{light,dark}.svg
├── bin/
│   └── mcp_server.mjs                 # 12 项工具 JSON-RPC 2.0 MCP 服务端与 MCP App 桥接层
├── lib/
│   ├── xmind_codec.mjs                # 安全加固 ZIP、双格式、主题布局与多模态图片读写引擎
│   ├── converters.mjs                 # 10 格式导入（含 .canvas/.opml/.mm/QA 逆向）+ 13 格式导出器
│   ├── analyzer.mjs                   # 三级树对齐结构化 Diff、跨文件检索与批量重构引擎
│   └── state_store.mjs                # 按对话隔离与磁盘实时监听的原子状态存储
├── sidecars/xmind_viewer/
│   ├── sidecar.json                   # 右侧边栏与全局全屏工作台注册清单
│   ├── main.mjs                       # Sidecar 后端（RPC 读写、多平台 Excel 导出、热同步）
│   └── ui.html                        # 6 大图型画布（下钻聚焦面包屑、小地图、主题色板、图片灯箱）
├── ui/
│   └── viewer.html                    # 内置 MCP App 视图入口
├── rules/
│   └── AGENTS.md                      # 自动输出 sidecar:// 胶囊与中英双语自适应规则
├── skills/
│   ├── xmind/SKILL.md                 # 核心 12 工具编排规范与数据结构指南
│   ├── xmind-codebase-architect/SKILL.md  # 代码库逆向架构图、调用链与源码行号直跳技能
│   ├── xmind-qa-testcases/SKILL.md    # 6 维 MECE 测试设计与禅道/MeterSphere/TAPD/TestLink 套件技能
│   ├── xmind-paper-synthesis/SKILL.md # 学术论文精读、多文献流派综述与多模态配图读写技能
│   └── xmind-incident-rca/SKILL.md    # 线上故障复盘、5-Whys 鱼骨根因分析与时间轴回溯技能
└── test/
    ├── run_tests.mjs                  # 25 组回归与安全测试
    └── image_resources.mjs            # MCP 与独立 CLI 的图片资源回归测试
```

</details>

---

<a id="formats"></a>

## 🔄 多格式互转矩阵

| 转&#8288;换&#8288;方&#8288;向 | 支&#8288;持&#8288;格&#8288;式 | 层级解析与元数据映射机制 |
| :--- | :--- | :--- |
| **双&#8288;向&#8288;互&#8288;转** | **Obsidian&nbsp;白&#8288;板** (`.canvas`) | 完整支持 JSON Canvas 1.0 规范：导出自动计算无重叠树坐标，`外框` ↔ `group` 分组框、`关联线` ↔ DAG 跨分支有向边双向无损映射。 |
| **双&#8288;向&#8288;互&#8288;转** | **OPML&nbsp;2.0&nbsp;/&nbsp;FreeMind** (`.opml`, `.mm`) | 打通**幕布（自动解码 `_mubu_text` 备注）、WorkFlowy、Logseq、MindNode、MarginNote、Freeplane**，完整保留备注、优先级/完成图标、超链接、折叠态与箭头连线。 |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **Markdown** (`.md`) | 自动剥离 YAML Frontmatter；精准解析多级标题与列表，并**自动将本地相对路径图片 `![alt](./assets/a.png)` 安全打包进 `.xmind` 节点**。 |
| **导&#8288;入&nbsp;→&nbsp;`.xmind`** | **Word&nbsp;文&#8288;档** (`.docx`) | 纯 Node 解析 OOXML 结构，按 `Heading 1–6` 标题样式与大纲级别生成层级树。 |
| **双&#8288;向&#8288;闭&#8288;环** | **六&#8288;大&nbsp;QA&nbsp;测&#8288;试&#8288;平&#8288;台** (`.xlsx`/`.csv`/`.xml`) | 精准导出 **`testcase_xlsx`（通用 Jira/PingCode）**、**`metersphere_xlsx`**、**`tapd_xlsx`**、**`zentao_csv`（UTF-8 BOM + `1~4` 数字优先级）** 与 **`testlink_xml`**；同时支持**从平台导出 Excel/CSV 逆向无损还原回带 `/A/B/C` 模块树与 `P0–P3` 图标的 `.xmind`**！ |
| **双&#8288;向&#8288;互&#8288;转** | **层&#8288;级&nbsp;Excel&nbsp;/&nbsp;CSV&nbsp;/&nbsp;TSV&nbsp;/&nbsp;HTML&nbsp;/&nbsp;TXT** | 多工作表 OOXML 层级表（含标记/标签/链接/备注双向还原）、标准转义 CSV/TSV 与网页/缩进纯文本大纲。 |
| **导&#8288;出&nbsp;←&nbsp;`.xmind`** | **待&#8288;办&nbsp;`tasks_md`&nbsp;/&nbsp;PNG&nbsp;/&nbsp;SVG&nbsp;/&nbsp;MD&nbsp;/&nbsp;Mermaid** | `tasks_md` 一键提取带面包屑路径、代码行号与依赖关系的 Markdown 行动清单；侧边栏支持一键导出 **2× 高清 `PNG`** 与矢量 **`SVG`**。 |
| **全&#8288;双&#8288;工&nbsp;↔&nbsp;`.xmind`** | **多&#8288;模&#8288;态&#8288;内&#8288;嵌&#8288;图&#8288;片** (`resources/*`) | **`image_path` / `attach_image` 魔数校验安全写图入包** + **`extract_xmind_images` 免 OCR 直通大模型多模态视觉**。 |

---

<a id="mcp-tools"></a>

## 🛠️ MCP 工具全集（`xmind_mcp` 共 12 项）

| 工&#8288;具&#8288;名&#8288;称 | 核&#8288;心&#8288;用&#8288;途 | 功能细节 |
| :--- | :--- | :--- |
| `open_xmind_viewer` | 侧&#8288;边&#8288;栏&#8288;打&#8288;开&#8288;导&#8288;图 | 将指定 `.xmind` 注册为当前对话的激活导图，并立即唤醒右侧边栏（及全局全屏）查看器。 |
| `create_mind_map` | 创&#8288;建&#8288;全&#8288;新&#8288;导&#8288;图 | 生成单画布或多画布 `.xmind` 文件，支持 `image_path` 本地配图内嵌、`structure_class` 专业布局、`theme` 主题预设、`callouts` 气泡标注、图标、源码行号链接、关联线、外框与概要。 |
| `read_xmind_file` | 分&#8288;层&#8288;与&#8288;子&#8288;树&#8288;读&#8288;取 | 解析新版或旧版 `.xmind` 全部元数据，支持 `max_depth` 骨架截断与 `subtree_id` / `subtree_path` 局部子树窗口读取，轻松应对千节点大导图。 |
| `extract_xmind_images` | 多&#8288;模&#8288;态&#8288;内&#8288;嵌&#8288;读&#8288;图 | 提取 `.xmind` 包内 `resources/*` 内嵌配图/截图，建立图片与所属节点路径映射，并返回原生 MCP 多模态 `image` 视觉块。 |
| `update_mind_map` | 增&#8288;量&#8288;与&#8288;批&#8288;量&#8288;引&#8288;擎 | 支持节点增删改、`move`、`reorder`、`attach_image`/`remove_image`、`set_structure`、`set_theme`、`add_callout`、`add_detached`、关联线/外框/概要、`search_and_replace` 正则替换、`batch_update` 批量打标及多画布 CRUD。 |
| `diff_mind_maps` | 三&#8288;级&#8288;结&#8288;构&#8288;化&nbsp;Diff | 对比两个版本 `.xmind` 或工作区文件与 `git_ref`（如 `"HEAD"`），精准识别新增、删除、改名、跨分支迁移与元数据变更，可选生成 `[+新增]/[~修改]/[-已删]/[⇄迁移]` 可视化评审导图。 |
| `search_mind_map` | 跨&#8288;文&#8288;件&#8288;检&#8288;索&#8288;与&#8288;待&#8288;办 | 在单文件或整个目录的多张 `.xmind` 中按关键词/安全正则、图标、标签、`todo_only` 未完成待办、源码链接或内嵌图片快速聚合检索。 |
| `analyze_mind_map` | 双&#8288;语&#8288;结&#8288;构&#8288;诊&#8288;断 | 统计深度分布、分支失衡率、过载节点及标记/图片/标注/代码链接/关联线数量，生成中英双语结构优化建议。 |
| `convert_to_xmind` | 10&nbsp;格&#8288;式&#8288;智&#8288;能&#8288;导&#8288;入 | 将 `.md`（含本地配图）、`.txt`、`.html`、`.docx`、`.xlsx`/`.csv`/`.tsv`（智能逆向还原 QA 用例树与层级元数据）、`.opml`（含幕布备注）、`.mm`、`.canvas` 转为 `.xmind`。 |
| `export_xmind` | 13&nbsp;格&#8288;式&#8288;逆&#8288;向&#8288;导&#8288;出 | 导出为 `markdown`、`mermaid`、`json`、`opml`、`mm`、`canvas`、`tasks_md`、`xlsx`、`testcase_xlsx`、`metersphere_xlsx`、`tapd_xlsx`、`zentao_csv` 或 `testlink_xml`。 |
| `list_xmind_files` | 工&#8288;作&#8288;区&#8288;导&#8288;图&#8288;检&#8288;索 | 防符号链接死循环、深度可控的 `.xmind` 目录扫描器，支持按文件名关键字快速过滤。 |
| `translate_xmind_titles` | 多&#8288;语&#8288;言&#8288;并&#8288;发&#8288;翻&#8288;译 | 6 协程并发翻译整张 `.xmind` 所有画布节点标题至目标语言，无损保留全部图片、布局、主题与元数据。 |

另存和翻译会保留源导图的内嵌图片。差异评审图使用目标导图中的图片，Git 对比时使用工作区版本。如果源文件里已经缺图，插件会在覆盖目标文件前停止保存。可用 `attach_image` 重新附上原图，或用 `remove_image` 移除失效引用。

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

## 🧠 五大内置专业领域技能包

| 技能包名称 | 适用场景与内置专业方法论 |
| :--- | :--- |
| **`xmind`** | 核心 12 工具编排规范、大导图子树读取与批量重构准则、多模态图片读写闭环及 `sidecar://` 侧边栏联动。 |
| **`xmind-codebase-architect`** | **代码库逆向架构与改造影响面分析**：基于真实仓库构建「系统拓扑（组织图）/ 核心调用链（逻辑图）/ 耦合风险面」多画布导图，挂载 `</>` 源码行号直跳与架构配图，并支持对比 `git HEAD` 审计架构漂移。 |
| **`xmind-qa-testcases`** | **PRD 6 维 MECE 测试用例与六大平台双向套件**：支持 `diff_mind_maps` 对比需求变更、一键导出禅道 CSV / MeterSphere / TAPD / TestLink / 通用 `.xlsx`，以及从测试平台表格逆向导回 `.xmind`。 |
| **`xmind-paper-synthesis`** | **学术论文精读与多文献流派综述**：支持将提取的论文图表通过 `image_path` 嵌入节点、调用 `extract_xmind_images` 多模态读图，并与 Obsidian `.canvas` / MarginNote `.opml` 无缝互转。 |
| **`xmind-incident-rca`** | **线上故障复盘与 5-Whys 鱼骨根因分析**：构建「鱼骨根因图（`fishbone`）+ 故障止血时间轴（`timeline`）+ 防复发改进项（`tasks_md`）」三画布复盘导图，支持 `</>` 故障行直跳与爆炸半径气泡标注。 |

---

<a id="shortcuts"></a>

## ⌨️ 画布交互与快捷键

| 快&#8288;捷&#8288;键&nbsp;/&nbsp;手&#8288;势 | 功能说明 |
| :--- | :--- |
| <kbd>F6</kbd>&nbsp;/&nbsp;`🎯 聚焦` | **子树下钻聚焦（Drill-down）**：将画布聚焦到当前子树并显示顶部可回退面包屑导航条（<kbd>Esc</kbd> 退出聚焦） |
| <kbd>M</kbd>&nbsp;/&nbsp;<kbd>?</kbd> | 一键开关右下角**可拖拽鸟瞰小地图**（<kbd>M</kbd>）或**中英双语快捷键速查面板**（<kbd>?</kbd>） |
| `导图·逻辑·组织·鱼骨·时间轴·大纲`&nbsp;&amp;&nbsp;`🎨` | 顶栏一键切换 **6 大可视化图型** 与 **5 套高审美主题配色**（经典 / 商务 / 暗黑 / 莫兰迪 / 彩虹） |
| `拖拽节点 → 目标父节点` | 画布上直接按住节点拖拽至新父节点完成**子树跨分支迁移**（内置翠绿落点光环提示与父子循环拦截） |
| <kbd>Alt</kbd> + <kbd>↑</kbd>&nbsp;/&nbsp;<kbd>↓</kbd> | 将当前选中节点在同级兄弟分支中上移或下移（属性栏顶部亦提供 `↑` / `↓` 按钮） |
| 点击 `</>`&nbsp;/&nbsp;`↗`&nbsp;/&nbsp;内&#8288;联&#8288;图&#8288;片 | 点击 `</>` 直跳 IDE 源码文件与行号（`vscode://file/...`），点击节点内联缩略图弹出高清大图灯箱 |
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

GitHub Actions 在 Ubuntu、macOS 和 Windows 上运行 25 组回归与安全测试。图片测试逐字节核对另存、翻译和差异评审图中的图片。翻译测试离线运行。

- **归档完整性、魔数图片校验与防炸弹保护**：内置 IEEE 802.3 CRC-32 校验、PNG/JPEG/GIF/WebP 二进制文件头魔数强校验（拦截伪装敏感文件与裸 SVG 脚本写入 `resources/*`）、路径穿越拦截、压缩炸弹上限保护、正则 ReDoS 防护以及原型链污染防护。
- **XSS 与超链接白名单过滤**：严格执行 `sanitizeHref` 协议白名单（允许 `http:`、`https:`、`mailto:`、导图内跨画布 `xmind:#topicId` 以及防目录穿越的 `vscode://file/<abs_path>:<line>` 源码跳转链接），彻底阻断 `javascript:`、`data:` 与裸 `file:` 注入。
- **跨平台原子落盘与并发队列**：采用兼容 Windows 文件锁的临时文件原子替换写入机制（`atomicWriteFileSync`）与 STDIO 串行变更队列，杜绝并发工具调用导致 `.xmind` 损坏或丢更新。

```bash
node test/run_tests.mjs
```

如需同时测试独立技能包，请先将环境变量 `XMIND_SKILL_DIR` 设为解压后含有 `SKILL.md` 的目录，再运行同一条命令。

---

<div align="center">

基于 [MIT License](./LICENSE) 开源许可发布 · 由 [Joseph_OY](https://github.com/JosephBH0622) 设计与维护 · [↑ 返回顶部](#top)

</div>
