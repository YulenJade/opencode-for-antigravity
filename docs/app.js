/* OpenCode for Antigravity — docs app.js
 * i18n (zh/en) · copy buttons · route tabs · GSAP ScrollTrigger animations
 */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * 1) i18n — full zh & en dictionaries (every data-i18n key in index.html)
   * ------------------------------------------------------------------ */
  var I18N = {
    zh: {
      'lang.toggle': 'English',
      'nav.architecture': '架构',
      'nav.savings': '省流对比',
      'nav.install': '安装',
      'nav.features': '功能',
      'nav.feedback': '反馈',
      'hero.title': '让 Antigravity 负责规划，重活交给 OpenCode。',
      'hero.subtitle': '一个开源的 Google Antigravity 插件，自动把编码、重构和深度分析委派给你本地的 OpenCode CLI —— DeepSeek 优先、按额度智能路由，并配有实时黑板控制台。',
      'cta.install': '一行命令安装',
      'cta.github': '在 GitHub 上查看',
      'hero.note': '本地优先 · 无中转服务 · node:sqlite 零依赖',
      'bb.title': '实时黑板',
      'bb.task': '任务',
      'bb.route': '路由',
      'bb.watchdog': '看门狗',
      'bb.quota': '节省额度',
      'showcase.title': '侧边栏实时控制台 — 演示',
      'tagline': '你的 Antigravity 额度应该花在思考上 —— 而不是干等上。',
      'arch.title': '路由与额度架构',
      'arch.subtitle': '选择一个层级，看看 Antigravity 如何规划、150 秒看门狗如何护航、OpenCode 如何路由执行。',
      'route.free': 'Free',
      'route.go': 'Go',
      'route.pro': 'Pro',
      'arch.n1': '规划与审查',
      'arch.n2': '看门狗 150 秒',
      'arch.n2s': '防卡死护栏',
      'arch.n3s': 'DeepSeek 优先匹配',
      'arch.capFree': 'Free 层：Antigravity 规划 → 看门狗守护 150 秒窗口 → OpenCode Free（DeepSeek）执行；遇到 429 或卡死会沿梯子降级重试，绝不自动升档。',
      'arch.capGo': 'Go 层：默认走 OpenCode Go 模型梯，遇到限流或卡死自动回退到 Free 模型。',
      'arch.capPro': 'Pro 层：只留给真正需要的任务 —— 大型重构与长上下文分析，且永远由用户显式选择。',
      'savings.title': '预计节省的 Antigravity 额度与原因',
      'savings.subtitle': '针对典型多步骤编码 / 调试任务的估算对比。以下为预估值，并非基准测试保证。',
      'savings.estimated': '预估 / 推算',
      'savings.without.title': '未装插件（直接使用 Antigravity）',
      'savings.without.tag': '基准 · 每轮重计全部历史',
      'savings.with.title': '已装插件（Antigravity + OpenCode）',
      'savings.with.tag': '瘦身总控 · 执行全部外包',
      'savings.quotaLabel': 'Antigravity 额度消耗',
      'savings.bloatLabel': '上下文膨胀',
      'savings.without.quotaNote': '5–20 轮工具循环；每轮都重新计费完整历史',
      'savings.without.bloat': '快速膨胀至 180K–200K 触发压缩',
      'savings.with.quotaNote': '1–2 轮总控交互；节省约 70%–90%',
      'savings.with.bloatShort': '精简线程',
      'savings.with.bloat': '读文件、测试重试与 DCP 压缩都留在 OpenCode 内',
      'savings.why.title': '为什么能省这么多',
      'savings.why1.title': '工具循环外包',
      'savings.why1.desc': '读 / 改 / 测循环在本地 OpenCode 执行，不再每轮向 Antigravity 重计完整历史。',
      'savings.why2.title': '无头 agy-worker 隔离',
      'savings.why2.desc': '干净的子会话轻量起步 —— 起始 token 从 19.7K 降至 10.8K（-45%），不拖累主线程。',
      'savings.why3.title': '零开销的简单问答',
      'savings.why3.desc': '简单提问和小改动留在 Antigravity 内 —— 不委派，也不增加额外握手。',
      'install.title': '一行命令安装',
      'install.subtitle': '支持 macOS、Windows 和 Linux。纯本地运行，中间没有任何中转。',
      'install.unix': 'macOS / Linux',
      'install.copy': '复制',
      'install.note': '安装器会把插件接入 Antigravity 并校验 OpenCode CLI。之后随时可以在侧边栏控制台一键更新。',
      'feat.title': '一个 Bento 装下所有',
      'feat.subtitle': '六大能力，让 Antigravity 保持轻盈、额度分毫必省。',
      'f1.title': '实时黑板',
      'f1.desc': '通过 node:sqlite 同步的毛玻璃侧边栏控制台 —— 会话、工具步骤和模型调用实时呈现。',
      'f2.title': '150 秒看门狗与防卡死护栏',
      'f2.desc': '自动检测卡死与 429 并自愈：终止运行、重新路由、沿模型梯降级重试。',
      'f3.title': 'DeepSeek 优先与 Go 模型匹配',
      'f3.desc': '免费模型优先，付费层只在值得时使用 —— 每层独立梯子，优雅回退。',
      'f4.title': '技能库按需加载（agy-skill）',
      'f4.desc': '领域技能即时加载，而不是把参考资料塞进每一个提示词。',
      'f5.title': '用量环图与分层分析',
      'f5.desc': '各层 token 消耗的实时环图，省了多少、花在哪里一目了然。',
      'f6.title': '零依赖 node:sqlite 与一键更新',
      'f6.desc': '不捆绑任何依赖；在控制台单击即可更新整个插件。',
      'faq.title': '常见问题',
      'q1': '它会把我的代码发送到别处吗？',
      'a1': '不会。OpenCode 在你的工作区本地运行，任何数据都不经过中转服务。',
      'q2': '它使用哪些模型？',
      'a2': '默认 DeepSeek 免费模型，其次是 OpenCode Go 梯，再是你自己的第三方 API key —— 绝不自动升级到付费层。',
      'q3': '运行卡住了怎么办？',
      'a3': '看门狗监控 stdout 与 SQLite WAL；静默 150 秒后终止运行、重新路由并自动重试。',
      'q4': '如何更新？',
      'a4': '打开侧边栏控制台点击更新 —— 或者直接重跑一行安装命令。',
      'fb.title': '反馈与问题',
      'fb.subtitle': '填写信息，一键打开预填好的 GitHub Issue。',
      'fb.type': '类型',
      'fb.type.bug': '问题反馈',
      'fb.type.feature': '功能建议',
      'fb.os': '操作系统',
      'fb.issueTitle': '标题',
      'fb.titlePlaceholder': '简要概括问题',
      'fb.details': '详细描述',
      'fb.detailsPlaceholder': '复现步骤、日志、使用场景或建议方案……',
      'fb.submit': '打开预填 GitHub Issue',
      'fb.choose': '浏览所有模板',
      'footer.feedback': '反馈 / Issues',
      'footer.repo': '仓库',
      'footer.releases': '版本发布'
    },
    en: {
      'lang.toggle': '中文',
      'nav.architecture': 'Architecture',
      'nav.savings': 'Savings',
      'nav.install': 'Install',
      'nav.features': 'Features',
      'nav.feedback': 'Feedback',
      'hero.title': 'Let Antigravity plan. OpenCode does the heavy lifting.',
      'hero.subtitle': 'An open-source Google Antigravity plugin that auto-delegates coding, refactoring and deep analysis to your local OpenCode CLI — DeepSeek-first, quota-aware, with a live blackboard console.',
      'cta.install': 'Install in one line',
      'cta.github': 'View on GitHub',
      'hero.note': 'Local-first · No relay service · node:sqlite zero-dependency',
      'bb.title': 'Live Blackboard',
      'bb.task': 'Task',
      'bb.route': 'Route',
      'bb.watchdog': 'Watchdog',
      'bb.quota': 'Quota saved',
      'showcase.title': 'Live side-pane console — demo',
      'tagline': 'Your Antigravity quota should be spent on thinking — not on waiting.',
      'arch.title': 'Routing & Quota Architecture',
      'arch.subtitle': 'Pick a tier to see how Antigravity plans, the 150s Watchdog guards the run, and OpenCode routes execution.',
      'route.free': 'Free',
      'route.go': 'Go',
      'route.pro': 'Pro',
      'arch.n1': 'Plans & reviews',
      'arch.n2': 'Watchdog 150s',
      'arch.n2s': 'Anti-stall guardrail',
      'arch.n3s': 'DeepSeek-first matching',
      'arch.capFree': 'Free tier: Antigravity plans → Watchdog guards the 150s window → OpenCode Free (DeepSeek) executes; on 429 or stall it retries down the ladder and never auto-upgrades.',
      'arch.capGo': 'Go tier: default routing to the OpenCode Go ladder, with automatic fallback to Free models on rate limits or stalls.',
      'arch.capPro': 'Pro tier: reserved for tasks that truly need it — heavy refactors and long-context analysis, always behind an explicit user choice.',
      'savings.title': 'Projected Antigravity Quota Savings & Why',
      'savings.subtitle': 'Estimated comparison for a typical multi-step coding or debugging task. Projected figures, not a benchmark guarantee.',
      'savings.estimated': 'Estimated / projected',
      'savings.without.title': 'Without Plugin (Direct Antigravity)',
      'savings.without.tag': 'Baseline · full history every round',
      'savings.with.title': 'With Plugin (Antigravity + OpenCode)',
      'savings.with.tag': 'Slim orchestrator · execution offloaded',
      'savings.quotaLabel': 'Antigravity Quota Used',
      'savings.bloatLabel': 'Context Bloat',
      'savings.without.quotaNote': '5–20 tool-loop turns; full history re-billed every round',
      'savings.without.bloat': 'Fast growth toward 180K–200K compaction',
      'savings.with.quotaNote': '1–2 orchestrator turns; ~70%–90% saved',
      'savings.with.bloatShort': 'Slim thread',
      'savings.with.bloat': 'File reads, test retries and DCP compression stay in OpenCode',
      'savings.why.title': 'Why It Saves So Much',
      'savings.why1.title': 'Tool-Loop Offloading',
      'savings.why1.desc': 'Read/edit/test loops run in local OpenCode instead of re-billing Antigravity\'s full history every turn.',
      'savings.why2.title': 'Headless agy-worker Isolation',
      'savings.why2.desc': 'Clean child sessions start lean — 19.7K → 10.8K start tokens (-45%) — without dragging the main thread along.',
      'savings.why3.title': 'Zero-Overhead Simple Q&A',
      'savings.why3.desc': 'Quick questions and small edits stay in Antigravity — no delegation, no extra handshake.',
      'install.title': 'One-line install',
      'install.subtitle': 'Runs on macOS, Windows and Linux. Local-only, no relay in the middle.',
      'install.unix': 'macOS / Linux',
      'install.copy': 'Copy',
      'install.note': 'The installer wires the plugin into Antigravity and verifies the OpenCode CLI. Update anytime with one click from the side-pane console.',
      'feat.title': 'Everything in one bento',
      'feat.subtitle': 'Six capabilities that keep Antigravity light and your quota intact.',
      'f1.title': 'Live Blackboard',
      'f1.desc': 'A frosted side-pane console synced via node:sqlite — sessions, tool steps and model calls appear in real time.',
      'f2.title': '150s Watchdog & Anti-Stall Guardrails',
      'f2.desc': 'Stalls and 429s are detected and auto-recovered: kill the run, reroute, and retry down the model ladder.',
      'f3.title': 'DeepSeek-First & Go Model Matching',
      'f3.desc': 'Free models first, paid tiers only when earned — per-tier ladders with graceful fallback.',
      'f4.title': 'Skill Vault On-Demand (agy-skill)',
      'f4.desc': 'Load domain skills just-in-time instead of bloating every prompt with references.',
      'f5.title': 'Usage Donut & Tier Analytics',
      'f5.desc': 'A live donut of token spend per tier, so you always know exactly what saved you what.',
      'f6.title': 'Zero-Dep node:sqlite & 1-Click Update',
      'f6.desc': 'No bundled dependencies; update the whole plugin from the console in a single click.',
      'faq.title': 'FAQ',
      'q1': 'Does this send my code anywhere?',
      'a1': 'No. OpenCode runs locally inside your workspace; nothing passes through a relay service.',
      'q2': 'Which models does it use?',
      'a2': 'DeepSeek free models by default, the OpenCode Go ladder next, and your own third-party API keys — never auto-upgrading to paid tiers.',
      'q3': 'What happens when a run stalls?',
      'a3': 'The Watchdog monitors stdout and the SQLite WAL; after 150s of silence it kills the run, reroutes, and retries automatically.',
      'q4': 'How do I update?',
      'a4': 'Open the side-pane console and click Update — or simply re-run the one-line installer.',
      'fb.title': 'Feedback & Issues',
      'fb.subtitle': 'Fill in the details and open a pre-filled GitHub issue in one click.',
      'fb.type': 'Type',
      'fb.type.bug': 'Bug Report',
      'fb.type.feature': 'Feature Request',
      'fb.os': 'OS',
      'fb.issueTitle': 'Title',
      'fb.titlePlaceholder': 'Short summary of the issue',
      'fb.details': 'Details',
      'fb.detailsPlaceholder': 'Steps to reproduce, logs, use case or proposed solution…',
      'fb.submit': 'Open Pre-filled GitHub Issue',
      'fb.choose': 'Browse all templates',
      'footer.feedback': 'Feedback / Issues',
      'footer.repo': 'Repository',
      'footer.releases': 'Releases'
    }
  };

  var LANG_KEY = 'oc_docs_lang';
  var COPY_LABEL = { zh: '已复制 ✓', en: 'Copied ✓' };

  function getLang() {
    var saved = null;
    try { saved = localStorage.getItem(LANG_KEY); } catch (e) { /* storage unavailable */ }
    if (saved === 'en' || saved === 'zh') return saved;
    var navLang = String(
      navigator.language ||
      (navigator.languages && navigator.languages[0]) ||
      ''
    ).toLowerCase();
    return navLang.indexOf('zh') === 0 ? 'zh' : 'en';
  }

  function applyLang(lang) {
    var dict = I18N[lang] || I18N.zh;
    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute('data-i18n');
      if (Object.prototype.hasOwnProperty.call(dict, key)) {
        nodes[i].textContent = dict[key];
      }
    }
    var phNodes = document.querySelectorAll('[data-i18n-placeholder]');
    for (var p = 0; p < phNodes.length; p++) {
      var pKey = phNodes[p].getAttribute('data-i18n-placeholder');
      if (Object.prototype.hasOwnProperty.call(dict, pKey)) {
        phNodes[p].setAttribute('placeholder', dict[pKey]);
      }
    }
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* ignore */ }
  }

  var lang = getLang();
  applyLang(lang);

  var langToggle = document.getElementById('langToggle');
  if (langToggle) {
    langToggle.addEventListener('click', function () {
      lang = lang === 'zh' ? 'en' : 'zh';
      applyLang(lang);
    });
  }

  /* ------------------------------------------------------------------ *
   * 2) Copy buttons — [data-copy="<target element id>"]
   * ------------------------------------------------------------------ */
  function flashCopied(btn) {
    var original = btn.textContent;
    btn.textContent = COPY_LABEL[lang] || COPY_LABEL.zh;
    btn.disabled = true;
    setTimeout(function () {
      btn.textContent = original;
      btn.disabled = false;
    }, 1600);
  }

  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* noop */ }
    document.body.removeChild(ta);
  }

  var copyBtns = document.querySelectorAll('[data-copy]');
  for (var c = 0; c < copyBtns.length; c++) {
    (function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.getAttribute('data-copy'));
        if (!target) return;
        var text = target.textContent.trim();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(
            function () { flashCopied(btn); },
            function () { legacyCopy(text); flashCopied(btn); }
          );
        } else {
          legacyCopy(text);
          flashCopied(btn);
        }
      });
    })(copyBtns[c]);
  }

  /* ------------------------------------------------------------------ *
   * 3) Architecture route switcher — [data-route='free'|'go'|'pro'] tabs
   * ------------------------------------------------------------------ */
  var archCard = document.getElementById('archCard');
  var routeTabs = document.querySelectorAll('.route-tab[data-route]');

  function setRoute(route) {
    if (!archCard) return;
    archCard.dataset.route = route;
    for (var i = 0; i < routeTabs.length; i++) {
      var active = routeTabs[i].getAttribute('data-route') === route;
      routeTabs[i].classList.toggle('active', active);
      routeTabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  for (var t = 0; t < routeTabs.length; t++) {
    (function (tab) {
      tab.addEventListener('click', function () {
        setRoute(tab.getAttribute('data-route'));
      });
    })(routeTabs[t]);
  }

  /* ------------------------------------------------------------------ *
   * 3b) Feedback generator — pre-filled GitHub issue URL
   * ------------------------------------------------------------------ */
  var fbType = 'bug';
  var fbPills = document.querySelectorAll('.fb-pill[data-fb-type]');
  var fbSubmit = document.getElementById('fbSubmit');
  var fbTitle = document.getElementById('fbTitle');
  var fbOs = document.getElementById('fbOs');
  var fbDetails = document.getElementById('fbDetails');

  for (var f = 0; f < fbPills.length; f++) {
    (function (pill) {
      pill.addEventListener('click', function () {
        fbType = pill.getAttribute('data-fb-type');
        for (var i = 0; i < fbPills.length; i++) {
          var active = fbPills[i] === pill;
          fbPills[i].classList.toggle('active', active);
          fbPills[i].setAttribute('aria-pressed', active ? 'true' : 'false');
        }
      });
    })(fbPills[f]);
  }

  if (fbSubmit) {
    fbSubmit.addEventListener('click', function () {
      var isBug = fbType === 'bug';
      var os = fbOs ? fbOs.value : 'macOS';
      var title = (fbTitle ? fbTitle.value.trim() : '') || (isBug ? '[Bug] ' : '[Feature] ');
      var details = fbDetails ? fbDetails.value.trim() : '';
      var bodyLines = isBug
        ? ['### Environment', '- OS: ' + os, '- Plugin Version: _fill in_', '- Model / Strategy: _fill in_', '', '### Steps to Reproduce / Logs', details || '_No details provided._']
        : ['### Summary', details || '_No details provided._', '', '### Use Case', '_Not provided_', '', '### Proposed Solution', '_Not provided_'];
      var params = [
        'labels=' + encodeURIComponent(isBug ? 'bug' : 'enhancement'),
        'title=' + encodeURIComponent(title),
        'body=' + encodeURIComponent(bodyLines.join('\n'))
      ].join('&');
      var url = 'https://github.com/YulenJade/opencode-for-antigravity/issues/new?' + params;
      window.open(url, '_blank', 'noopener,noreferrer');
    });
  }

  /* ------------------------------------------------------------------ *
   * 4) GSAP 3.13 + ScrollTrigger animations
   *    Guarded: skip when GSAP is missing or reduced motion is preferred,
   *    so every element keeps its CSS opacity (1) and stays visible.
   * ------------------------------------------------------------------ */
  var reducedMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (window.gsap && window.ScrollTrigger && !reducedMotion) {
    gsap.registerPlugin(ScrollTrigger);

    // Hero staggered entrance
    gsap.from('.hero-copy > *', {
      y: 28,
      opacity: 0,
      duration: 0.7,
      ease: 'power2.out',
      stagger: 0.12
    });
    gsap.from('.blackboard', {
      y: 32,
      opacity: 0,
      duration: 0.8,
      ease: 'power2.out',
      delay: 0.35
    });
    gsap.from('.showcase', {
      y: 36,
      opacity: 0,
      duration: 0.8,
      ease: 'power2.out',
      delay: 0.5
    });

    // Tagline word-by-word scroll reveal (#revealText)
    var revealText = document.getElementById('revealText');
    if (revealText) {
      var words = revealText.textContent.trim().split(/\s+/);
      revealText.innerHTML = words.map(function (w) {
        return '<span class="reveal-word" style="display:inline-block">' + w + '</span>';
      }).join(' ');
      gsap.from(revealText.querySelectorAll('.reveal-word'), {
        opacity: 0,
        y: 24,
        rotateX: -60,
        ease: 'power2.out',
        stagger: 0.06,
        scrollTrigger: {
          trigger: '#taglineReveal',
          start: 'top 75%',
          once: true
        }
      });
    }

    // Bento card reveals (once: true)
    var bentos = document.querySelectorAll('.bento-grid .bento');
    for (var b = 0; b < bentos.length; b++) {
      gsap.from(bentos[b], {
        y: 40,
        opacity: 0,
        duration: 0.6,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: bentos[b],
          start: 'top 88%',
          once: true
        }
      });
    }

    // Savings section reveals (once: true)
    var savingsCards = document.querySelectorAll('.savings-col, .why-card');
    for (var k = 0; k < savingsCards.length; k++) {
      gsap.from(savingsCards[k], {
        y: 32,
        opacity: 0,
        duration: 0.6,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: savingsCards[k],
          start: 'top 90%',
          once: true
        }
      });
    }

    // Section headers gentle fade-up
    var secHeads = document.querySelectorAll('.sec-head');
    for (var s = 0; s < secHeads.length; s++) {
      gsap.from(secHeads[s], {
        y: 24,
        opacity: 0,
        duration: 0.6,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: secHeads[s],
          start: 'top 85%',
          once: true
        }
      });
    }
  }
  /* No else branch: without GSAP, elements stay at their CSS default opacity:1. */
})();
