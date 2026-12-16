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
      'nav.features': '功能',
      'nav.modules': '模块',
      'nav.install': '安装',
      'nav.skills': '旗下出品',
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
      'f1.title': '自动委派与三级范围',
      'f1.desc': '自动把重活委派出去，并在 Code / Standard / All 三级范围间切换 —— 实时写入 rules/AGENTS.local.md，下一轮立即生效，无需重启。',
      'f2.title': '实时黑板控制台',
      'f2.desc': '毛玻璃侧边栏控制台每 2.5 秒通过 node:sqlite 轮询 opencode.db —— 按工作区隔离，实时呈现会话与工具步骤，空闲后自动清空。',
      'f3.title': '150 秒看门狗与 JSON 循环护栏',
      'f3.desc': 'run-opencode.mjs 消费 --format json 遥测数据，150 秒静默即终止，同一工具重复 4 次即中止循环，并沿模型梯自动回退。',
      'f4.title': '无头 agy-worker 隔离',
      'f4.desc': '无头工作会话会剥离重型 MCP 与技能 —— 起始 token 从 19.7K 降至 10.8K（-45%），且不影响你日常交互使用的 OpenCode。',
      'f5.title': '用量环图与分层分析',
      'f5.desc': '实时环图叠加各层 token 与成本明细，配合 panel-usage，省了多少、花在哪里一目了然。',
      'f6.title': '一键更新与账号管理',
      'f6.desc': '检查 GitHub Release、一键更新整个插件，并在同一控制台切换 DeepSeek / OpenCode 账号 —— 无任何捆绑依赖。',
      'f7.title': '第三方 API 中转、多方案切换与并发批处理 MCP',
      'f7.desc': '支持 OpenAI 兼容、OpenRouter 与 Anthropic (/v1/messages) 接口，内置多配置方案切换、实时模型与生图模型自动识别、余额查询、对话/生图链路测试及并发批处理。',
      'modules.title': '插件内部与 CLI 参考',
      'modules.subtitle': '真正驱动插件的文件结构，以及运行脚本支持的全部参数。',
      'modules.anatomy.title': '插件结构',
      'modules.anatomy.subtitle': '仓库中实际交付的五组模块 —— 每个只负责一件事。',
      'm1.role': '黑板边车服务',
      'm1.desc': 'Node 边车与毛玻璃界面，通过 node:sqlite 轮询 opencode.db，提供实时会话、工具步骤、看门狗状态、更新与账号切换。',
      'm2.role': '运行器与护栏 CLI',
      'm2.desc': '以 --format json 启动 OpenCode，执行 150 秒看门狗与 4 次重复工具中止，失败时沿模型梯回退并解析运行遥测。',
      'm3.role': '委派规则',
      'm3.desc': 'AGENTS.md 提供全局委派指引，AGENTS.local.md 则保存三级范围切换器实时写入的本地范围（Code / Standard / All）。',
      'm4.role': '工作技能',
      'm4.desc': '教会 Antigravity 何时该委派、如何带上正确参数调用 run-opencode.mjs，以及如何把工作结果总结给用户。',
      'm5.role': '跨平台安装器',
      'm5.desc': 'macOS / Linux 与 Windows 的一行安装脚本，负责把插件接入 Antigravity、校验 OpenCode CLI，并让更新保持一键完成。',
      'm6.role': '第三方 API 评审与批处理 MCP',
      'm6.desc': '零依赖本地 MCP 服务，提供跨模型代码评审、高并发批处理、按需生图、多方案预设切换与可用模型自动探测。',
      'm7.role': 'Agentic 方法论技能',
      'm7.desc': '中英文 Agent 方法论 Skill，涵盖 Outcome First、复述对齐、单问反向采访、术语补齐、Poteto Mode / Anti-Jobs 与高信任工程倒金字塔。',
      'skills.eyebrow': 'YULENJADE 旗下出品 · 开源 AGENT SKILLS',
      'skills.title': '旗下出品 · 高信任 Agent Skills',
      'skills.subtitle': '专为 Google Antigravity 打造的开源 Agent Skill 合集 —— 融合结果导向方法论、省流本地委派与跨模型验证。',
      'skills.cta.playbook': '在 GitHub 查看 Poteto Playbook',
      'skills.cta.home': '返回插件首页',
      'skills.spotlight.title': '重点推荐：poteto-agentic-playbook',
      'skills.spotlight.subtitle': '遵循渐进式披露的中英文双语方法论 Skill —— SKILL.md 保持精简，详细模板与检查表按需加载。',
      'skills.pb.heading': '六阶段 Agentic 工作流与高信任工程',
      'skills.pb.credits': '灵感来源于 Lauren Tan (@poteto) 公开分享 · 独立方法论重构，不含任何原闭源代码。',
      'skills.s1.t': '1. Outcome First（苹果派而非菜谱）',
      'skills.s1.d': '先锁定最终业务成果，质疑并简化纯人工历史步骤。',
      'skills.s2.t': '2. Paraphrase Before Acting（复述对齐）',
      'skills.s2.d': '复杂任务动手前，先用自己的话复述目标、前提与计划，确认无偏差再执行。',
      'skills.s3.t': '3. Reverse Interview（单问反向采访）',
      'skills.s3.d': '每次只问 1 个高杠杆问题，依次挖出决策规则、权威数据源与停下求助的边界。',
      'skills.s4.t': '4. Vocabulary Bridging（术语补齐）',
      'skills.s4.d': '当需求描述模糊时，先给出 3–5 个领域精准术语及简短解释供选择，不盲猜。',
      'skills.s5.t': '5. Poteto Mode & Anti-Jobs（减法与禁忌）',
      'skills.s5.d': '贯彻 Laziness、Subtract Before Add、Experience First、Prove It Works，明确单一职责与反向禁忌清单。',
      'skills.s6.t': '6. Inverted Pyramid of Trust（高信任工程）',
      'skills.s6.d': '仅编程任务：架构与 API 洁净 > 确定性检查 > 运行时证据 > 自然语言规则。',
      'skills.catalog.title': '全部旗下 Skill 矩阵',
      'skills.catalog.subtitle': '可独立安装，也可随 OpenCode for Antigravity 一键部署。',
      'skills.c1.desc': '中英文方法论 Skill，聚焦工作流自动化、单问反向采访、Bot Anti-Jobs 与高信任 AI 编程。',
      'skills.c2.desc': '将编码、重构、调试与深度分析委派给本地 OpenCode CLI，支持 DeepSeek 优先路由与 150 秒看门狗护栏。',
      'skills.c3.desc': '通过零依赖 CheapAI MCP 提供跨模型代码评审、并发文本批处理与按需生图能力。',
      'skills.openRepo': '查看仓库 ↗',
      'skills.viewSkill': '查看 SKILL.md ↗',
      'skills.install.title': '安装命令',
      'skills.install.subtitle': '支持用户级或项目级独立安装 poteto-agentic-playbook，也可一键安装完整 OpenCode 插件（内含全部内置 Skill）。',
      'skills.install.user': '用户级 (~/.gemini/config/skills/)',
      'skills.install.proj': '项目级 (.agents/skills/)',
      'skills.install.plugin': '完整插件 (macOS / Linux)',
      'skills.install.trigger': '在 Antigravity 中手动触发：输入 /poteto-agentic-playbook 并附上你的任务即可。',
      'copy': '复制',
      'modules.cli.title': 'run-opencode.mjs CLI 与参数参考',
      'modules.cli.subtitle': '无头运行器接受的参数 —— 按需自由组合。',
      'flag.fast': '跳过规划步骤，优先启动最快的免费模型。',
      'flag.session': '按 id 续接已有 OpenCode 会话，而不是新建会话。',
      'flag.worktree': '在隔离的 git worktree（可选命名）中运行，保持主工作区干净。',
      'flag.agent': '指定要运行的 OpenCode agent 或子代理，设为 none 则跳过默认 agent。',
      'flag.dryrun': '只打印解析后的命令、模型梯与工作区，不启动 OpenCode。',
      'flag.noguard': '为交互式调试关闭 150 秒看门狗与循环护栏。',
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
      'nav.features': 'Features',
      'nav.modules': 'Modules',
      'nav.install': 'Install',
      'nav.skills': 'Our Skills',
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
      'f1.title': 'Auto-Delegate & 3-Tier Scope',
      'f1.desc': 'Heavy work is delegated automatically, and the scope switches between Code, Standard and All — writing rules/AGENTS.local.md live so the next turn follows the new scope without a restart.',
      'f2.title': 'Live Blackboard Console',
      'f2.desc': 'A frosted side-pane console polls opencode.db through node:sqlite every 2.5s — workspace-scoped, streaming sessions and tool steps in real time, and auto-clearing when the workspace goes idle.',
      'f3.title': '150s Watchdog & JSON Loop Guard',
      'f3.desc': 'run-opencode.mjs consumes --format json telemetry, kills a silent run at 150s, aborts any tool repeated 4x in a loop, and falls back down the model ladder automatically.',
      'f4.title': 'Headless agy-worker Isolation',
      'f4.desc': 'Headless worker sessions strip heavy MCPs and skills — cutting start tokens from 19.7K to 10.8K (-45%) while leaving your interactive OpenCode setup untouched.',
      'f5.title': 'Usage Donut & Tier Analytics',
      'f5.desc': 'A live donut plus token and cost breakdown per tier, backed by panel-usage, so you can see exactly what saved quota and where it went.',
      'f6.title': 'One-Click Update & Auth Manager',
      'f6.desc': 'Checks GitHub releases, updates the whole plugin in one click, and switches DeepSeek / OpenCode accounts from the same console — no bundled dependencies.',
      'f7.title': 'Third-Party API Relay, Multi-Profile & Batch MCP',
      'f7.desc': 'Connect OpenAI-compatible, OpenRouter, or Anthropic relays with multi-profile switching, live model & image-model auto-detection, balance lookup, chat/image chain tests, and concurrent batching.',
      'modules.title': 'Inside the Plugin & CLI Reference',
      'modules.subtitle': 'The real files that power the plugin, plus every flag accepted by the runner script.',
      'modules.anatomy.title': 'Plugin Anatomy',
      'modules.anatomy.subtitle': 'Five module groups shipped in the repository — each one owns a single job.',
      'm1.role': 'Blackboard sidecar',
      'm1.desc': 'Node sidecar and frosted UI that poll opencode.db via node:sqlite, serving live sessions, tool steps, watchdog state, updates and account switching.',
      'm2.role': 'Runner & guardrail CLI',
      'm2.desc': 'Spawns OpenCode with --format json, enforces the 150s watchdog and 4x repeat-tool abort, walks the model ladder on failure and parses run telemetry.',
      'm3.role': 'Delegation rules',
      'm3.desc': 'Global delegation guidance in AGENTS.md plus the live local scope (Code / Standard / All) written to AGENTS.local.md by the 3-tier switcher.',
      'm4.role': 'Worker skill',
      'm4.desc': 'Teaches Antigravity when to delegate, how to call run-opencode.mjs with the right flags, and how to summarize the worker result back to the user.',
      'm5.role': 'Cross-platform installers',
      'm5.desc': 'One-line installers for macOS / Linux and Windows that wire the plugin into Antigravity, verify the OpenCode CLI and keep updates one click away.',
      'm6.role': 'Third-party API relay MCP',
      'm6.desc': 'Zero-dependency MCP server providing cross-model code review, concurrent batch inference, image generation, multi-profile switching, and live model detection.',
      'm7.role': 'Agentic Playbook skill',
      'm7.desc': 'Bilingual methodology skill for outcome-first scoping, paraphrase alignment, single-question reverse interviews, vocabulary bridging, Anti-Jobs, and high-trust engineering.',
      'skills.eyebrow': 'MADE BY YULENJADE · OPEN-SOURCE AGENT SKILLS',
      'skills.title': 'Our Skills · Built for High-Trust Agentic Work',
      'skills.subtitle': 'A curated collection of open-source Agent Skills crafted for Google Antigravity — combining outcome-first methodology, quota-saving local delegation, and cross-model verification.',
      'skills.cta.playbook': 'View Poteto Playbook on GitHub',
      'skills.cta.home': 'Back to Plugin Home',
      'skills.spotlight.title': 'Flagship Release: poteto-agentic-playbook',
      'skills.spotlight.subtitle': 'An independent, bilingual (EN/ZH) methodology Skill following progressive disclosure — keeping SKILL.md lean while loading detailed templates and checklists on demand.',
      'skills.pb.heading': '6-Stage Agentic Workflow & High-Trust Engineering',
      'skills.pb.credits': 'Inspired by Lauren Tan (@poteto) public sharing · Independent methodology reconstruction with zero original closed-source code.',
      'skills.s1.t': '1. Outcome First',
      'skills.s1.d': 'Lock down the finished business outcome first (the apple pie, not the recipe) and simplify legacy manual steps.',
      'skills.s2.t': '2. Paraphrase Before Acting',
      'skills.s2.d': 'Restate goal, assumptions, constraints, and plan before making changes or running irreversible actions.',
      'skills.s3.t': '3. Reverse Interview',
      'skills.s3.d': 'Ask strictly one high-leverage question at a time to uncover decision rules, authoritative sources, and stop boundaries.',
      'skills.s4.t': '4. Vocabulary Bridging',
      'skills.s4.d': 'Offer 3–5 precise domain terms with plain definitions when requirements feel vague, instead of guessing blindly.',
      'skills.s5.t': '5. Poteto Mode & Anti-Jobs',
      'skills.s5.d': 'Apply Laziness, Subtract Before Add, Experience First, Prove It Works, plus explicit Single Responsibility & Anti-Jobs.',
      'skills.s6.t': '6. Inverted Pyramid of Trust',
      'skills.s6.d': 'For coding tasks: Architecture/API cleanliness > Deterministic checks > Runtime evidence > Natural-language rules.',
      'skills.catalog.title': 'All Skills in Our Lineup',
      'skills.catalog.subtitle': 'Install standalone or together with OpenCode for Antigravity.',
      'skills.c1.desc': 'Bilingual playbook for workflow automation, single-question reverse interviews, bot Anti-Jobs, and high-trust engineering.',
      'skills.c2.desc': 'Delegates coding, refactoring, debugging, and analysis to local OpenCode CLI with DeepSeek-first routing and 150s watchdog guardrails.',
      'skills.c3.desc': 'Cross-model code review, concurrent text batching, and on-demand image generation via zero-dependency CheapAI MCP tools.',
      'skills.openRepo': 'Repository ↗',
      'skills.viewSkill': 'View SKILL.md ↗',
      'skills.install.title': 'Install Commands',
      'skills.install.subtitle': 'Install poteto-agentic-playbook standalone (user-level or project-level), or install the full OpenCode plugin with all bundled skills.',
      'skills.install.user': 'User-level (~/.gemini/config/skills/)',
      'skills.install.proj': 'Project-level (.agents/skills/)',
      'skills.install.plugin': 'Full Plugin (macOS / Linux)',
      'skills.install.trigger': 'Manual trigger in Antigravity: type /poteto-agentic-playbook followed by your task.',
      'copy': 'Copy',
      'modules.cli.title': 'run-opencode.mjs CLI & Flags Reference',
      'modules.cli.subtitle': 'Flags accepted by the headless runner — mix and match as needed.',
      'flag.fast': 'Skip planning passes and launch the fastest available free model first.',
      'flag.session': 'Resume an existing OpenCode session by id instead of starting a fresh one.',
      'flag.worktree': 'Run inside an isolated git worktree (optionally named) so the main checkout stays clean.',
      'flag.agent': 'Choose the OpenCode agent or subagent to run, or none to bypass the default agent.',
      'flag.dryrun': 'Print the resolved command, model ladder and workspace without spawning OpenCode.',
      'flag.noguard': 'Disable the 150s watchdog and loop guard for interactive debugging.',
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
    var bentos = document.querySelectorAll('.bento-grid .bento, .modules-grid .module-card');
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
