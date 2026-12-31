/** Build the six static GitHub Pages documents from the manifest and both policies. */
import assert from 'node:assert/strict';

const toolkit = 'https://www.agensi.io/skills/xmind-mind-map-toolkit';
const routes = ['', 'privacy/', 'security/'];
const languages = ['en', 'zh'];
const branch = lang => lang === 'en' ? '' : 'zh/';
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;');

// Only the small subset used in PRIVACY.md and SECURITY.md. Fail the build
// when a new block type or a non-HTTPS link needs explicit rendering support.
function policy(markdown, lang, repo) {
  const sections = markdown.split(/^## (?:English|简体中文)\s*$/m);
  assert.equal(sections.length, 3);
  const inline = line => {
    const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g);
    return parts.map((part, i) => {
      if (i % 2 === 0) return escape(part);
      if (part.startsWith('`')) return '<code>' + escape(part.slice(1, -1)) + '</code>';
      if (part.startsWith('**')) return '<strong>' + escape(part.slice(2, -2)) + '</strong>';
      const [, label, url] = part.match(/^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/) || [];
      assert.ok(url, 'Unsupported policy link ' + part);
      const href = url.startsWith(repo + '/blob/main/PRIVACY.md') ? '../privacy/' : url;
      return `<a href="${escape(href)}">${escape(label)}</a>`;
    }).join('');
  };
  return sections[lang === 'en' ? 1 : 2].trim().split(/\n{2,}/).map(block => {
    if (block.startsWith('### ')) return '<h2>' + inline(block.slice(4)) + '</h2>';
    if (block.startsWith('- ')) return '<ul>' + block.split('\n').map(line => {
      assert.ok(line.startsWith('- '));
      return '<li>' + inline(line.slice(2)) + '</li>';
    }).join('') + '</ul>';
    assert.ok(!/^[#>|`]/.test(block), 'Unsupported policy block');
    return '<p>' + inline(block) + '</p>';
  }).join('\n');
}

const arrow = '<span aria-hidden="true">↗</span>';
const icon = path => `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
const download = icon('M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4');
const terminal = icon('m4 6 6 6-6 6m9 0h7');
const globe = icon('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18');
const copy = icon('M9 9h11v11H9zM15 5V4H4v11h1');

function landing({ t, lang, base, repo, version, readme }) {
  const views = [
    ['balanced', t('Map', '导图'), t('A launch plan with four branches and priority markers', '四个分支和优先级标记组成的发布计划')],
    ['timeline', t('Timeline', '时间线'), t('The same plan laid out along a timeline', '沿时间线排列的发布计划')],
    ['outline', t('Outline', '大纲'), t('The same plan as a nested outline', '以大纲呈现的发布计划')],
  ];
  const clone = `git clone ${repo}.git `;
  const platforms = [
    ['unix', 'macOS / Linux', clone + '~/.gemini/config/plugins/xmind'],
    ['win', 'Windows', clone + '"$env:USERPROFILE\\.gemini\\config\\plugins\\xmind"'],
  ];
  const choices = (name, label, items, render) => `<fieldset class="switch ${name}">
    <legend class="sr">${label}</legend>
    ${items.map(([id, title], i) => `<input class="sr" type="radio" name="${name}" id="${id}"${i ? '' : ' checked'}><label for="${id}">${title}</label>`).join('\n    ')}
    ${items.map(([id, , value]) => `<div class="pane ${id}">${render(id, value)}</div>`).join('\n    ')}
  </fieldset>`;
  return `<main id="main">
  <section class="hero wrap">
    <div class="intro">
      <a class="version" href="${repo}/releases/tag/v${version}">v${version} <span aria-hidden="true">·</span> ${t('Release notes', '更新日志')} ${arrow}</a>
      <h1>${t('Mind maps in<br><em>Antigravity.</em>', '在 <em>Antigravity</em><br>编辑思维导图')}</h1>
      <p>${t('Open an .xmind file beside your code. Edit branches, compare revisions and turn a plan into an Excel checklist.', '在代码旁打开 .xmind 文件，编辑分支、对比版本，把发布计划导出为 Excel 检查清单。')}</p>
      <div class="actions"><a class="button" href="#install">${terminal} ${t('Install plugin', '安装插件')}</a>
        <a class="link" href="#skill">${t('Offline skill', '独立离线技能')} <span aria-hidden="true">↓</span></a></div>
    </div>
    <figure>
      ${choices('preview', t('Preview the editor', '预览编辑器'), views, (id, alt) =>
        `<a href="${base}media/${id}-${lang}.png" aria-label="${t('Enlarge preview', '查看大图')} · ${alt}"><img width="1760" height="1104" src="${base}media/${id}-${lang}.png" alt="${alt}"${id === 'balanced' ? ' fetchpriority="high"' : ' loading="lazy"'}></a>`)}
      <figcaption><a class="sample" download="${t('Atlas', '发布计划')}.xmind" href="${base}media/atlas-${lang}.xmind">${download} ${t('Sample .xmind', '示例 .xmind')}</a></figcaption>
    </figure>
  </section>

  <div class="setup" id="install"><div class="wrap">
    <div class="section-heading"><h2>${t('Choose your setup', '选择使用方式')}</h2>
      <span>${t('Zero npm packages. Plugin uses Antigravity’s built-in runtime; standalone CLI uses Node.js 20.15+ / 22.2+.', '零 npm 依赖。插件使用 Antigravity 内置运行时，独立 CLI 支持 Node.js 20.15+ / 22.2+。')}</span></div>
    <div class="editions">
      <section>
        <h3>${t('Antigravity plugin', 'Antigravity 插件')}</h3>
        <p>${t('Use the side pane or full-screen editor with 12 public MCP tools and five built-in skills. For a new install, run this command in your terminal, then reload Antigravity.', '在侧栏或全屏编辑器中使用 12 个公开 MCP 工具和 5 项内置技能。首次安装时在终端执行下方命令，然后重新加载 Antigravity。')}</p>
        ${choices('os', t('Choose a shell', '选择终端'), platforms, (id, command) =>
          `<div class="command"><code>${escape(command)}</code><button type="button" hidden aria-label="${t('Copy command', '复制命令')}">${copy}</button></div>`)}
        <p class="hint" role="status">${t('On Windows use PowerShell. Save open drafts before updating.', 'Windows 请使用 PowerShell。升级前先保存草稿。')}</p>
        <a class="link" href="${readme}#quick-start">${t('Plugin guide', '插件使用指南')} ${arrow}</a>
      </section>
      <section id="skill">
        <h3>${t('Standalone skill', '独立技能包')}</h3>
        <p>${t('Use 11 local commands without the viewer. Run searches, convert documents and export maps from a terminal or an agent. Translation requires a local dictionary.', '不打开查看器也能用 11 条本地命令，在终端或智能体中搜索、转换和导出导图。翻译只使用本地词典。')}</p>
        <a class="button secondary" href="${toolkit}">${t('Get it free on Agensi', '在 Agensi 免费获取')} ${arrow}</a>
        <p class="hint">${t('Extract the ZIP, then open SKILL.md in the xmind-mindmap folder.', '解压 ZIP，打开 xmind-mindmap 文件夹中的 SKILL.md。')}</p>
        <a class="link" href="${repo}/blob/main/skill/SKILL.md">${t('CLI reference', 'CLI 命令参考')} ${arrow}</a>
      </section>
    </div>
  </div></div>
  <section class="wrap data">
    <h2>${t('Where your data goes', '数据会去哪里')}</h2>
    <div><p>${t('Files are processed locally. Your AI host can see tool results. When you request translation without a dictionary, the plugin sends topic titles to Google Translate. Notes are optional. Set ', '导图在本地处理，AI 宿主可以看到工具结果。使用插件翻译时，如果没有提供词典，节点标题会发送给 Google 翻译。备注默认不发送。设置 ')}<code>allow_network: false</code>${t(' to require offline translation.', ' 可强制使用离线词典。')}</p>
    <div class="actions"><a class="link" href="privacy/">${t('Privacy controls', '隐私设置')} →</a><a class="link" href="security/">${t('Report a vulnerability', '私密报告漏洞')} →</a></div></div>
  </section>
</main>`;
}

export function buildSite(source, sync) {
  const { author, repository, homepage, version } = JSON.parse(source('plugin.json'));
  const repo = repository.url.replace(/\.git$/, '');
  const project = 'Antigravity Xmind';
  const urls = [];
  sync('docs/media/logo.svg', source('assets/logo.svg'));
  for (const lang of languages) {
    const zh = lang === 'zh';
    const other = zh ? 'en' : 'zh';
    const t = (en, cn) => zh ? cn : en;
    const readme = repo + '/blob/main/' + t('README.md', 'README.zh-CN.md');
    const names = [project, t('Privacy policy', '隐私说明'), t('Security policy', '安全政策')];
    const descriptions = [
      t('Edit Xmind files in Antigravity or use the standalone offline CLI. View examples, compare versions and export to Markdown, Excel, OPML and more.', '在 Antigravity 中编辑 Xmind 思维导图，或使用独立离线技能。查看示例、对比版本，导出 Markdown、Excel、OPML 等格式。'),
      t('What the plugin and CLI read, save and share. Control online translation, images and viewer history.', '了解插件和独立技能读取、保存和分享的数据，管理在线翻译、图片及查看器历史。'),
      t('Report a security issue privately. Learn about supported releases, local file access and limits.', '私密报告安全问题，了解支持的版本、本地文件权限和限制。'),
    ];
    for (const [index, route] of routes.entries()) {
      const root = route ? '../' : './';
      const base = (zh ? '../' : '') + (route ? '../' : '') || './';
      const local = branch(lang) + route;
      const canonical = homepage + local;
      const title = index ? names[index] + ' · ' + project :
        project + t(' · Mind map editor and offline CLI', ' · 思维导图编辑器与离线技能');
      const meta = {
        '@context': 'https://schema.org', '@type': 'SoftwareSourceCode', name: project,
        author: { '@type': 'Person', name: author.name, url: author.url },
        codeRepository: repo, url: homepage, license: repo + '/blob/main/LICENSE',
        version, programmingLanguage: 'JavaScript', runtimePlatform: 'Node.js',
        inLanguage: ['en', 'zh-CN'], description: descriptions[0],
      };
      const body = route
        ? `<main id="main" class="policy wrap">
  <a class="back" href="${root}">← ${project}</a>
  <article><h1>${names[index]}</h1>
${policy(source(route.slice(0, -1).toUpperCase() + '.md'), lang, repo)}
  </article>
  <a class="back" href="#top">↑ ${t('Back to top', '回到顶部')}</a>
</main>`
        : landing({ t, lang, base, repo, version, readme });
      urls.push(canonical);
      sync('docs/' + local + 'index.html', `<!doctype html>
<!-- Generated by tools/build.mjs. Edit tools/site.mjs or the source policies. -->
<html lang="${t('en', 'zh-CN')}" id="top">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'">
  <title>${title}</title>
  <meta name="description" content="${escape(descriptions[index])}">
  <meta name="author" content="${escape(author.name)}">
  <link rel="canonical" href="${canonical}">
  <link rel="alternate" hreflang="en" href="${homepage}${route}">
  <link rel="alternate" hreflang="zh-CN" href="${homepage}zh/${route}">
  <link rel="alternate" hreflang="x-default" href="${homepage}${route}">
  <meta property="og:title" content="${title}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${canonical}">
  <meta property="og:description" content="${escape(descriptions[index])}">
  <meta property="og:image" content="${homepage}media/balanced-${lang}.png">
  <link rel="icon" href="${base}media/logo.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${base}site.css">${route ? '' : `
  <script type="application/ld+json">${JSON.stringify(meta).replaceAll('<', '\\u003c')}</script>
  <script defer src="${base}site.js"></script>`}
</head>
<body>
<a class="skip" href="#main">${t('Skip to content', '跳到正文')}</a>
<header class="wrap">
  <a class="brand" href="${root}"><img src="${base}media/logo.svg" width="34" height="34" alt="">${project}</a>
  <nav aria-label="${t('Main', '主导航')}">
    <a href="${readme}">${t('Guide', '指南')}</a>
    ${routes.slice(1).map((path, i) => `<a href="${root}${path}"${route === path ? ' aria-current="page"' : ''}>${[t('Privacy', '隐私'), t('Security', '安全')][i]}</a>`).join('\n    ')}
    <a href="${repo}">GitHub ${arrow}</a>
  </nav>
  <a class="locale" lang="${t('zh-CN', 'en')}" href="${base}${branch(other)}${route}">${globe} ${t('中文', 'EN')}</a>
</header>
${body}
<footer class="wrap"><span>${t('Maintained by', '维护者')} <a href="${author.url}">${escape(author.name)}</a> · <a href="${repo}/blob/main/LICENSE">MIT</a></span>
  <div><a href="${root}privacy/">${names[1]}</a><a href="${root}security/">${names[2]}</a><a href="${repo}/releases">${t('Releases', '版本记录')} ${arrow}</a></div>
</footer>
</body>
</html>
`);
    }
  }
  sync('docs/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => '  <url><loc>' + url + '</loc></url>').join('\n')}
</urlset>
`);
}
