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

[核心亮点](#highlights) · [一键安装](#quick-start) · [系统架构](#architecture) · [导入与导出](#formats) · [MCP 工具集](#mcp-tools) · [五项内置技能](#domain-skills) · [快捷键](#shortcuts) · [安全与测试](#testing)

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
    <img alt="侧栏和全屏编辑、图片、差异比较、12 项公开 MCP 工具和 5 项内置技能" src="./assets/features-zh-light.svg" width="100%" />
  </picture>
</p>

---

<a id="quick-start"></a>

## 🚀 一键安装

将仓库克隆到 Antigravity 插件目录即可加载。使用 Node.js 22.2 或更新版本，也可使用 20.x 系列的 20.15 及以上版本。运行插件无需额外安装依赖。

**macOS / Linux**

```bash
git clone https://github.com/JosephBH0622/antigravity-xmind.git ~/.gemini/config/plugins/xmind
```

**Windows (PowerShell)**

```powershell
git clone https://github.com/JosephBH0622/antigravity-xmind.git "$env:USERPROFILE\.gemini\config\plugins\xmind"
```

插件提供 **12 项公开 MCP 工具**、5 项查看器内部接口和 5 项内置技能。侧栏和全屏共用编辑器与文件处理逻辑，支持中英双语、5 套主题、5 种图形视图和大纲。升级前请先保存当前草稿。

### 独立技能包

运行 `node tools/build.mjs` 可生成 `dist/xmind-mindmap.zip` 和经过校验的解压目录。解压到技能目录后，按 [SKILL.md](./skill/SKILL.md) 使用 11 条离线 CLI 命令。两端共用 30 个更新动作和 5 个别名。界面、对话联动、MCP 视觉块和可选在线翻译由插件提供。独立版使用本地翻译词典。

### 编辑和保存

- **保护原件**。新建、转换、翻译和导出的默认文件名会避开同名文件。显式替换已有输出需要确认或传 `overwrite: true`（CLI 为 `--overwrite`）。导出与可视化 Diff 不能覆盖输入。层级 Excel 默认生成 `*_export.xlsx`，再次导出依次加 `_2`、`_3`。
- **并发编辑**。查看器保存前核对文件版本。若其他窗口已写入，可将草稿另存为副本，再重开原件。CLI 和 MCP 更新默认原地写入，建议把读取返回的 `file_version` 作为 `expected_version` 传回。批量编辑可用 `dry_run` 或 `--dry-run` 预览命中数。
- **定位节点**。画布从 0 编号。操作内可单独传 `sheet_index`。优先用 `target_id`，也可用唯一完整标题、路径或 `["设计","A/B"]` 这样的路径数组。`"/"` 表示根节点。重名时会列出候选 ID 和路径。空筛选及未知条件会报错。仅在确需修改整张画布时用 `"filter":{"all":true}`。
- **保留结构**。修改布局和折叠状态可以撤销。向左逻辑图、树表格、纵向时间轴等结构使用相近视图预览，未主动切换图形布局时会保留源结构。根节点深度为 0，超过 100 会停止写入并报错。
- **检索与比较**。列表和搜索用 `limit`、`offset` 分页，默认每页 100 条，最多 500 条，目录默认向下 4 层。`errors`、`files_truncated` 和 `truncated` 区分文件错误、目录扫描范围和结果分页。Diff 的 `comparison_scope` 列出参与比较的字段和排除项，后者包括无关附件、富文本排版和未知扩展。

### 开箱提示词示例

| 常见场景 | 对话指令示例 |
| :--- | :--- |
| **代码库逆向架构图（组织图 + 暗黑主题 + 源码直跳）** | `“逆向梳理当前仓库的核心架构与调用链，生成带 </> 源码行号跳转、跨模块关联线和暗黑主题的多画布 Xmind 导图并在侧边栏打开。”` |
| **PRD 双版本 Diff → QA 用例导出** | `“对比 PRD_v1.xmind 与 PRD_v2.xmind 的变更差异，更新测试用例导图并同步导出禅道 CSV、MeterSphere .xlsx 与 TestLink XML。”` |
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
├── plugin.json                        # Antigravity 插件清单（v2.3.0）与推荐提示词配置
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
│   ├── commands.mjs / interface.mjs / mcp_tools.mjs   # 共用命令、参数与格式表
│   ├── files.mjs / workbook.mjs       # 版本校验、输出路径和分组
│   ├── viewer.mjs / text_layout.mjs   # 查看器文件服务和文字排版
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
├── skill/                            # 独立技能和 CLI 入口源文件
├── tools/build.mjs                    # 同步双入口并构建独立技能包
└── test/
    ├── run_tests.mjs                  # 插件与打包后的独立技能回归
    ├── image_resources.mjs            # 图片和附件保留
    ├── upgrade_checks.mjs             # 写入安全、互操作与数据保留
    └── browser/                       # 可选界面与排版测试
```

</details>

---

<a id="formats"></a>

## 🔄 导入与导出

支持 10 种导入类型和 13 种命令导出格式。建议保留 `.xmind` 原件继续编辑。导出前用 `export_xmind` 的 `dry_run: true` 或 CLI 的 `export --dry-run` 查看目标路径和字段限制。命令导出不会打包原图的二进制图片。

| 方向 | 格式 | 可以保留的内容和限制 |
| --- | --- | --- |
| 导入和导出 | Markdown `.md`（`markdown`） | 标题、列表、复选框和备注。导入支持本地相对路径图片。注释保留画布与节点元数据。 |
| 导入和导出 | OPML `.opml`、FreeMind `.mm` | 大纲、备注、链接及扩展字段。FreeMind 还支持关联箭头。OPML 支持 `_url` 和幕布备注。 |
| 导入和导出 | JSON Canvas `.canvas` | 根据换行和文本长度估算卡片高度。支持画布分区、分组、链接和关联边。实际显示受客户端及字体影响。 |
| 导入和导出 | 层级 Excel `.xlsx`（`xlsx`） | 每个节点一行，通过 ID 和父 ID 区分同名任务。保留辅助列以恢复层级、备注、标签、标记和链接。工作表名称受 Excel 限制。原表公式和样式留在源表中。 |
| 仅导入 | `.docx`、`.txt`、`.html`、`.csv`、`.tsv` | 提取标题、段落、列表、支持的链接或表格结构。表格可按已知表头识别测试用例。 |
| 仅导出 | `json`、`mermaid`、`tasks_md` | JSON 是包含主题和关联线的画布数组，图片仅保留引用。Mermaid 展示层级，任务 Markdown 提取可执行条目。 |
| QA 导出 | `testcase_xlsx`、`metersphere_xlsx`、`tapd_xlsx`、`zentao_csv`、`testlink_xml` | 映射用例、优先级、步骤和预期结果，按顺序逐步配对。导入仅支持可识别的 Excel 或分隔表格，TestLink XML 仅导出。 |
| 查看器导出 | PNG、SVG | 按当前图形视图导出可见内容。PNG 默认 2 倍，最长边限制为 8192 像素。缺图或超出预览预算时会提示。 |

本工具导出后再导入时，`markdown`、`opml`、`mm`、`canvas` 和层级 `xlsx` 可以保留多张画布、同名节点、备注、标记、标签及链接。第三方软件重新保存时可能移除注释或扩展属性。复杂样式、概要、标注及附件请以原件为准。

---

<a id="mcp-tools"></a>

## 🛠️ MCP 工具全集（`xmind_mcp` 共 12 项）

| 工&#8288;具&#8288;名&#8288;称 | 核&#8288;心&#8288;用&#8288;途 | 功能细节 |
| :--- | :--- | :--- |
| `open_xmind_viewer` | 侧&#8288;边&#8288;栏&#8288;打&#8288;开&#8288;导&#8288;图 | 将指定 `.xmind` 注册为当前对话的激活导图，并立即唤醒右侧边栏（及全局全屏）查看器。 |
| `create_mind_map` | 创&#8288;建&#8288;全&#8288;新&#8288;导&#8288;图 | 生成单画布或多画布 `.xmind` 文件，支持 `image_path` 本地配图内嵌、`structure_class` 专业布局、`theme` 主题预设、`callouts` 气泡标注、图标、源码行号链接、关联线、外框与概要。 |
| `read_xmind_file` | 分&#8288;层&#8288;与&#8288;子&#8288;树&#8288;读&#8288;取 | 读取新版或旧版 `.xmind` 的画布、节点和支持的元数据，支持 `max_depth` 骨架截断与 `subtree_id` / `subtree_path` 局部子树窗口读取，轻松应对千节点大导图。 |
| `extract_xmind_images` | 多&#8288;模&#8288;态&#8288;内&#8288;嵌&#8288;读&#8288;图 | 提取 `.xmind` 包内 `resources/*` 内嵌配图/截图，建立图片与所属节点路径映射，并返回原生 MCP 多模态 `image` 视觉块。 |
| `update_mind_map` | 增&#8288;量&#8288;与&#8288;批&#8288;量&#8288;引&#8288;擎 | 支持节点增删改、`move`、`reorder`、`attach_image`/`remove_image`、`set_structure`、`set_theme`、`add_callout`、`add_detached`、关联线/外框/概要、`search_and_replace` 正则替换、`batch_update` 批量打标及多画布 CRUD。 |
| `diff_mind_maps` | 三&#8288;级&#8288;结&#8288;构&#8288;化&nbsp;Diff | 对比两个版本 `.xmind` 或工作区文件与 `git_ref`（如 `"HEAD"`），精准识别新增、删除、改名、跨分支迁移与元数据变更，可选生成 `[+新增]/[~修改]/[-已删]/[⇄迁移]` 可视化评审导图。 |
| `search_mind_map` | 跨&#8288;文&#8288;件&#8288;检&#8288;索&#8288;与&#8288;待&#8288;办 | 在单文件或整个目录的多张 `.xmind` 中按关键词/安全正则、图标、标签、`todo_only` 未完成待办、源码链接或内嵌图片快速聚合检索。 |
| `analyze_mind_map` | 双&#8288;语&#8288;结&#8288;构&#8288;诊&#8288;断 | 统计深度分布、分支失衡率、过载节点及标记/图片/标注/代码链接/关联线数量，生成中英双语结构优化建议。 |
| `convert_to_xmind` | 10&nbsp;格&#8288;式&#8288;智&#8288;能&#8288;导&#8288;入 | 将 `.md`（含本地配图）、`.txt`、`.html`、`.docx`、`.xlsx`/`.csv`/`.tsv`（智能逆向还原 QA 用例树与层级元数据）、`.opml`（含幕布备注）、`.mm`、`.canvas` 转为 `.xmind`。 |
| `export_xmind` | 13&nbsp;格&#8288;式&#8288;逆&#8288;向&#8288;导&#8288;出 | 导出为 `markdown`、`mermaid`、`json`、`opml`、`mm`、`canvas`、`tasks_md`、`xlsx`、`testcase_xlsx`、`metersphere_xlsx`、`tapd_xlsx`、`zentao_csv` 或 `testlink_xml`。 |
| `list_xmind_files` | 工&#8288;作&#8288;区&#8288;导&#8288;图&#8288;检&#8288;索 | 防符号链接死循环、深度可控的 `.xmind` 目录扫描器，支持按文件名关键字快速过滤。 |
| `translate_xmind_titles` | 翻译 | 传 `translations_json` 可离线使用本地词典。未提供词典时，插件会将待翻译文本发送到 Google 翻译。备注默认不参与。 |

图片支持 PNG、JPEG、GIF 和 WebP。单张新图片上限 15 MiB，内联预览总预算 18 MiB。用 `extract_xmind_images` 或 `extract-images --output-dir` 提取原始图片，默认仅提取仍被引用的图片。移除最后一处引用会清理对应图片，共享图片和其他附件继续保留。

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
| **`xmind-qa-testcases`** | 从 PRD 设计六个维度的用例，按步骤与预期结果导出到 Excel、禅道 CSV 或 TestLink XML。 |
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
| 双击或 <kbd>F2</kbd> | 原位编辑标题。<kbd>Shift+Enter</kbd> 换行，<kbd>Enter</kbd> 确认，<kbd>Esc</kbd> 取消。输入法组词时按回车留在编辑器。 |
| <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> | 按空间左右侧与层级父子逻辑，在父节点、子节点与同级分支间丝滑键盘导航 |
| <kbd>Tab</kbd> / <kbd>Enter</kbd> | 画布获得焦点时添加子主题或同级主题。焦点在工具栏时用于移动焦点或激活按钮。 |
| <kbd>Delete</kbd>&nbsp;/&nbsp;<kbd>Backspace</kbd> | 安全删除选中分支并自动清理关联的悬空虚线箭头（中心根节点受保护不可误删） |
| <kbd>Space</kbd>&nbsp;/&nbsp;`+N`&nbsp;徽&#8288;章 | 一键折叠或展开当前节点的下级子分支，并在节点尾部显示折叠子节点数量胶囊 |
| `PNG` / `SVG` / `Excel ▾` | 导出当前图形或工作簿，写入 Excel 前会显示目标路径。 |
| <kbd>0</kbd> / `Ctrl+滚轮` | 适应可视区或围绕光标缩放。超大图可适应到 15% 以下，最大放大到 280%。 |
| <kbd>Ctrl/⌘+Z</kbd> / <kbd>Ctrl/⌘+S</kbd> | 撤销最多 35 步，或保存标题及详情草稿。 |

---

<a id="testing"></a>

## 🛡️ 安全加固与持续集成验证

GitHub Actions 配置了 Ubuntu、macOS 和 Windows 三个平台，使用 Node.js 22。每个平台先校验两份查看器和技能说明，再构建、解压并测试独立包。测试校验归档 CRC、解压上限、图片格式、链接协议和路径处理，还会验证并发写入、冲突副本及两端的更新动作。

```bash
node tools/build.mjs --check
node test/run_tests.mjs
```

默认测试会在临时目录中构建独立包。指定 `XMIND_SKILL_DIR` 时会测试该目录下的独立版，缺少文件会失败。更新共享模块后运行 `node tools/build.mjs` 同步生成文件。界面测试的可选依赖和运行方法见 [浏览器测试](./test/browser/README.md)。

---

<div align="center">

基于 [MIT License](./LICENSE) 开源许可发布 · 由 [Joseph_OY](https://github.com/JosephBH0622) 设计与维护 · [↑ 返回顶部](#top)

</div>
