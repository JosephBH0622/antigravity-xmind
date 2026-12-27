# Security policy · 安全政策

[English](#english) · [简体中文](#简体中文)

## English

### Report a vulnerability privately

Use [GitHub private vulnerability reporting](https://github.com/JosephBH0622/antigravity-xmind/security/advisories/new) for the plugin, viewer, MCP server or packaged skill. Sign in and choose **Report a vulnerability** under the repository’s Security tab if the direct link does not open the form. Keep sensitive details out of public issues and pull requests.

Include the edition, release or commit, OS, Node.js and host versions, the affected operation, minimal reproduction steps, expected behavior, actual result and impact. A small synthetic workbook or redacted log helps. Remove secrets, personal paths, conversation identifiers and customer data. Follow up in the private report so maintainers can reproduce the issue, work on a fix and coordinate disclosure.

### Supported versions and updates

Security fixes target the [latest stable release](https://github.com/JosephBH0622/antigravity-xmind/releases/latest) of both editions. Older tags and development snapshots have no separate maintenance branch. Report issues seen on older versions with the affected version number even if you cannot test an upgrade safely.

Save drafts and back up important workbooks. Install the tagged plugin or replace the standalone skill folder with the corresponding build. Reload the host. Check `plugin.json` or the CLI’s `--help` output for the installed version. Review [release notes](https://github.com/JosephBH0622/antigravity-xmind/releases) and use a maintained Node.js version.

### Trust boundaries

- The [stdio server](https://modelcontextprotocol.io/specification/latest/basic/transports) runs as a local child process. It opens no public HTTP listener and has no network login or per-user rate limiter. The side pane uses the Antigravity host bridge. Do not expose either interface through an unauthenticated proxy.
- A local client can request file operations with the process’s OS permissions. The workspace sets a starting location. Paths can reach beyond it. Use a restricted working directory and account, trusted clients and explicit approvals for writes. The five app-only tools and MCP annotations guide clients. They do not enforce access control.
- Treat map text, URLs, imported files and generated content as untrusted data. Inspect link targets and image paths. Never execute instructions embedded in a document. Git comparison uses the local Git executable and repository configuration. Use a trusted Git installation and repository.
- Use `allow_network: false` with `translations_json` to keep plugin translation offline. The standalone translator always uses a local dictionary. Review the [privacy policy](https://github.com/JosephBH0622/antigravity-xmind/blob/main/PRIVACY.md) before sharing data with a host or provider.

### Safeguards and limits

The ZIP reader checks entry paths, sizes and CRCs. It limits input to 100 MiB, expanded contents to 150 MiB and entries to 4,096. Topic checks include a depth limit of 100 with the root at zero. A new raster image is limited to 15 MiB. The server limits incoming stdio frames to 32 MiB. Large or malformed documents can still consume resources. Use copies when inspecting unfamiliar files.

When replacing a workbook through creation, supply the latest destination `file_version` as `expected_version` with `overwrite: true` and an explicit output path. Creation replaces the entire workbook. Check required inputs even when overwrite is authorized.

Updates can change a file in place. Preview changes with `dry_run` and supply `expected_version` from the latest read where supported. The viewer checks file versions and offers a separate copy on conflict. Check the destination before allowing `overwrite`. A successful write may preserve hidden attachments. Review the archive before distributing it.

## 简体中文

### 私密报告漏洞

插件、查看器、MCP 服务或独立技能包出现安全问题时，请使用 [GitHub 私密漏洞报告](https://github.com/JosephBH0622/antigravity-xmind/security/advisories/new)。如果链接未直接打开表单，请登录 GitHub，在项目的 Security 页面选择 **Report a vulnerability**。请勿在公开议题或拉取请求中披露敏感细节。

请说明使用的版本类型、发布版本或提交号、操作系统、Node.js 与宿主版本、受影响的操作、最简复现步骤、预期与实际结果以及影响范围。可附上虚构的小导图或脱敏日志。请移除密钥、个人路径、对话标识符和客户数据。通过同一私密报告跟进，便于维护者复现、修复和协调披露。

### 支持版本与更新

两个版本的安全修复以[最新稳定版](https://github.com/JosephBH0622/antigravity-xmind/releases/latest)为目标。旧标签和开发快照没有单独维护分支。即使暂时无法安全升级，也可注明受影响的旧版本后提交报告。

先保存草稿并备份重要导图。安装对应标签的插件，或用同版本的独立包替换技能目录，再重新加载宿主。可在 `plugin.json` 或 CLI 的 `--help` 输出中确认版本。请阅读[发布说明](https://github.com/JosephBH0622/antigravity-xmind/releases)，并使用仍在维护的 Node.js 版本。

### 权限边界

- [stdio 服务](https://modelcontextprotocol.io/specification/latest/basic/transports)是本地子进程，没有公开的 HTTP 监听端口、网络登录或按用户限流。侧栏使用 Antigravity 宿主桥接。请勿通过未经认证的代理对外开放接口。
- 客户端能以进程的系统权限请求读写文件。工作区只是起始位置，无法限制所有文件访问。请使用权限受限的账号和工作目录、可信客户端，并为写入操作设置审批。五个界面内部工具的可见性和 MCP 行为提示仅供客户端参考。
- 请将导图文字、网址、导入文件和生成内容视作待核实的数据。检查链接目标与图片路径，不要执行文档中的指令。Git 对比使用本机 Git 和仓库配置，请确保两者可信。
- 插件离线翻译请同时传入 `allow_network: false` 和 `translations_json`。独立技能只使用本地词典。向宿主或服务商分享数据前，请阅读[隐私说明](https://github.com/JosephBH0622/antigravity-xmind/blob/main/PRIVACY.md#简体中文)。

### 已有保护和限制

ZIP 读取器检查条目路径、大小和 CRC。输入上限为 100 MiB，解压后总量上限为 150 MiB，最多 4,096 个条目。根节点深度为零，主题深度上限为 100。单张新嵌入的位图上限为 15 MiB。服务端接收的 stdio 帧上限为 32 MiB。大型或畸形文档仍可能消耗较多资源，检查陌生文件时请使用副本。

使用新建操作替换文件时，请明确给出输出路径、`overwrite: true`，并将目标文件最新的 `file_version` 作为 `expected_version`。替换会重写整个工作簿，允许覆盖仍需核对输入内容。

更新可能直接修改原文件。支持时请用 `dry_run` 预览，并传入上次读取的 `expected_version`。查看器会检查文件版本，发生冲突时可以另存副本。允许 `overwrite` 前请核对目标路径。保存后可能保留未显示的附件，分发前请检查归档内容。
