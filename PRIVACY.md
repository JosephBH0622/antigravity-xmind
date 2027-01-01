# Privacy policy · 隐私说明

[English](#english) · [简体中文](#简体中文)

## English

Updated 27 December 2026. This policy covers the Antigravity Xmind plugin, its local MCP server, both viewers and the standalone Xmind Mind Map Toolkit maintained by [Joseph_OY](https://github.com/JosephBH0622).

The tools run on your computer. They have no project account, analytics, advertising or background upload to the maintainer. The main choices that affect disclosure are online translation, the host you use and what you share with it.

### Keep translation local

- The standalone CLI requires a dictionary. Pass `--translations-file` or `--translations-json`. Missing entries keep their original text.
- For the plugin, pass `translations_json` to `translate_xmind_titles`. Set `allow_network: false` as well to stop before any translation request or write if the dictionary is missing. A dictionary never falls back to Google. These settings only affect the current translation call.
- Without a dictionary the plugin defaults to online translation. It sends distinct nonblank topic titles across the workbook and the target language to `translate.googleapis.com` as HTTPS query parameters. Only `include_notes: true` adds topic notes. Sheet names, file paths, images, labels and the workbook itself are not separate request fields. Titles and notes may themselves contain private data.
- Online translation has a per-call budget of 200 requests by default. Set `max_requests` from 1 to 1,000. Retries count toward it. Set `max_retries: 0` to disable the single retry on temporary failures. If the initial request count would exceed the budget, no text is sent. Cancellation stops pending work but cannot recall text already sent.
- Google receives the request and connection information such as the source IP. URLs can appear in service or inspecting proxy logs. Review [Google’s privacy policy](https://policies.google.com/privacy) before using online translation. The maintainer cannot erase provider logs.

### What stays on disk

The tools read the files you select, including workbooks, imports, images, dictionaries and edit instructions. List and search can traverse directories. The viewer looks for maps in the workspace and output folders up to five levels deep and can reopen a recent or discovered file. Use a dedicated working folder.

Saves, conversions, exports, extracted images and conflict copies remain until you remove them. Depending on the command, check the selected destination, source folder, workspace or current directory. The plugin’s fallback output folder is `~/Documents/XmindOutput`, configurable with `XMIND_MCP_DEFAULT_OUTPUT_DIR` or the server’s `--default-output-dir`. Updates can change the source in place. A saved copy may retain attachments and unreferenced resources. Inspect it before sharing.

The plugin writes `viewer_state.json` with up to 30 recent paths, the last selection, active sheet, language, revision counters and, when supplied, conversation IDs with selections and timestamps. Per-conversation entries have no automatic expiry. The standalone CLI does not write this viewer history.

- For the MCP server, check `--data-dir` first, then `XMIND_PLUGIN_DATA`. Antigravity can supply the plugin data path.
- Otherwise look under `plugin_data/xmind` in the first available location among `ANTIGRAVITY_SIDECAR_APP_DATA_DIR`, `ANTIGRAVITY_APP_DATA_DIR`, `ANTIGRAVITY_EXECUTABLE_DATA_DIR` and `~/.gemini/antigravity`.
- To clear history, save drafts, stop the plugin and remove only `viewer_state.json` from the relevant data directories. Discovery can still find files on disk. Remove unwanted outputs, backups and synced copies separately.

The viewer keeps recent workbook snapshots in memory until eviction or process exit. Writes may create temporary files and locks alongside the destination. Git comparison invokes local Git and briefly writes a revision under the system temporary directory. Normal cleanup runs after use. After an interrupted workbook save, opening the original can report the associated draft path and version. An explicit recovery or the next protected write preserves the draft in a separate `Recovered-….xmind` file beside the original, or a `.partial` file for incomplete bytes. The copy can contain the same private content and attachments. Review it before sharing or deleting it. Older temporary files with no verifiable owner are left in place. Git settings, including on-demand fetches in partial clones, are outside this tool’s control.

### What your host can see

MCP clients, the app and agents running the CLI can receive arguments, paths, errors, search matches, notes and workbook data. The viewer loads images for display. `extract_xmind_images` can return image blocks by default. Set `return_multimodal_images: false` for metadata without inline images. Leave `include_unreferenced` off to exclude unused images. In the CLI, `--include-base64` adds image data. Limit reads with `include_notes: false` or `--include-notes false` where supported.

Attaching a branch passes its outline and file context to the conversation. AI expansion can save a draft and send the file path, topic title, ancestry and IDs to the host. Copying an outline writes to the system clipboard. Opening a link may launch another app or website. Your host, model provider, shell history, clipboard manager and backup services have their own storage and deletion controls. Use local files for sensitive CLI inputs instead of putting text directly on a command line.

### Website and contact

The documentation site uses no project analytics, cookies or upload forms. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) logs IP addresses for security. GitHub, Agensi and external sites handle visits, accounts and downloads under their own policies.

Use [project issues](https://github.com/JosephBH0622/antigravity-xmind/issues) only for public, non-sensitive questions. For a potential disclosure or security bug, [report privately on GitHub](https://github.com/JosephBH0622/antigravity-xmind/security/advisories/new). Use synthetic examples and remove identifying paths, tokens and private workbooks.

## 简体中文

更新于 2026 年 12 月 27 日。本说明适用于 [Joseph_OY](https://github.com/JosephBH0622) 维护的 Antigravity Xmind 插件、本地 MCP 服务、侧栏和全屏查看器，以及独立技能 Xmind Mind Map Toolkit。

工具在你的电脑上运行，无需项目账号，没有内置统计、广告或向维护者后台上传文件的功能。需要重点留意在线翻译、宿主应用以及主动分享给宿主的内容。

### 如何让翻译保持离线

- 独立 CLI 必须提供本地词典，使用 `--translations-file` 或 `--translations-json`。未匹配的文字保留原样。
- 插件调用 `translate_xmind_titles` 时提供 `translations_json`。建议同时设置 `allow_network: false`，这样即使漏传词典，也会在请求和写入前停止。有词典时不会回退到 Google。这些参数只约束本次翻译调用。
- 未提供词典时，插件默认在线翻译。它会将整份导图中的非空节点标题去重，逐条与目标语言一起放在 HTTPS 查询参数中发送至 `translate.googleapis.com`。仅当 `include_notes: true` 时才会发送节点备注。请求不会单独附带画布名、路径、图片、标签或导图文件。标题和备注本身可能包含隐私。
- 在线翻译每次调用默认最多发送 200 个请求。可将 `max_requests` 设为 1 至 1,000，重试也计入预算。使用 `max_retries: 0` 可关闭临时故障时的单次重试。初始请求数超过预算时不会发送文字。取消可停止尚未完成的工作，无法收回已发送的内容。
- Google 能收到请求及来源 IP 等连接信息。服务端或检查流量的代理可能记录网址。使用前请阅读 [Google 隐私政策](https://policies.google.com/privacy)。项目维护者无法删除服务商的日志。

### 本地保存了什么

工具会读取你选择的导图、导入文档、图片、词典和编辑指令。列出文件和搜索时可以遍历目录。查看器会在工作区和输出目录中向下查找最多五层，也可能重新打开最近使用或发现的导图。建议使用独立工作目录。

保存的文件、转换及导出结果、提取的图片和冲突副本会一直保留到你自行删除。请按操作检查指定路径、源文件目录、工作区或当前目录。插件的备用输出目录为 `~/Documents/XmindOutput`，可用 `XMIND_MCP_DEFAULT_OUTPUT_DIR` 或服务参数 `--default-output-dir` 指定。更新操作可以直接修改原件。副本可能保留附件和未引用资源，分享前请检查。

插件将最近最多 30 条路径、上次选择、当前画布、界面语言和修订计数写入 `viewer_state.json`。宿主提供对话 ID 时，文件还会按对话保存选择和时间戳，这些条目不会自动过期。独立 CLI 不写入查看器历史。

- MCP 服务优先使用 `--data-dir`，其次为 `XMIND_PLUGIN_DATA`。Antigravity 可以直接传入插件数据目录。
- 默认在以下首个可用目录的 `plugin_data/xmind` 下查找，顺序为 `ANTIGRAVITY_SIDECAR_APP_DATA_DIR`、`ANTIGRAVITY_APP_DATA_DIR`、`ANTIGRAVITY_EXECUTABLE_DATA_DIR` 和 `~/.gemini/antigravity`。
- 清除历史前先保存草稿并停用插件，只删除相应数据目录中的 `viewer_state.json`。查看器仍能发现磁盘上的导图。输出文件、备份和同步副本需分别清理。

查看器在内存中暂存近期工作簿快照，直至被替换或进程退出。写入时可能在目标旁生成临时文件和锁。Git 对比会调用本机 Git，短暂将历史版本写入系统临时目录。正常完成后会清理，保存中断后，打开原件时可能返回对应的草稿路径和版本。显式恢复或下次受保护的写入会在原件旁保留 `Recovered-….xmind` 副本，未写完的内容保留为 `.partial`。副本也可能含有私密信息和附件，请核对后再分享或删除。旧版本中无法核实归属的临时文件保持原状。部分克隆按需下载等行为由 Git 配置决定。

### 宿主能看到什么

MCP 客户端、查看器和运行 CLI 的智能体可能收到参数、路径、错误、检索结果、备注和导图数据。查看器会加载图片。`extract_xmind_images` 默认可返回图片块，设置 `return_multimodal_images: false` 可只返回元数据。保持 `include_unreferenced` 关闭可排除未使用图片。CLI 的 `--include-base64` 会附带图片内容。读取时可用 `include_notes: false` 或 `--include-notes false` 省略备注。

将分支附到对话会传递分支大纲和文件上下文。AI 扩写可能先保存草稿，再向宿主发送文件路径、节点标题、上级路径和标识符。复制大纲会写入系统剪贴板。打开链接可能启动其他应用或访问网站。宿主、模型服务、终端历史、剪贴板及备份各有保存和清理机制。敏感的 CLI 输入建议通过本地文件提供。

### 网站与联系

项目网站没有自建统计、Cookie 或上传表单。[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) 会出于安全目的记录访问者的 IP 地址。GitHub、Agensi 及其他外部网站各自处理访问、账号和下载数据。

[项目议题](https://github.com/JosephBH0622/antigravity-xmind/issues) 只适合讨论可公开的非敏感问题。发现潜在泄露或安全缺陷时，请在 GitHub [私密报告](https://github.com/JosephBH0622/antigravity-xmind/security/advisories/new)。请使用虚构示例，去掉真实路径、令牌和私人导图。
