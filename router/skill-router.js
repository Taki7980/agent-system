// Canonical skill router v5 for Claude Code, Codex, Antigravity, OpenCode, and CLI queries.
// Indexes ~/.agents/skills + extra provider roots + workspace overrides
// (disk cache index-v5.json isolated per AGENT_SYSTEM_HOME) and combines prompt sanitization, pure-question filtering,
// weighted symptom rules, precomputed BM25, workspace tie-breaking, conflict-group dedup, explicit-mention guards,
// and size-aware slot-2 gating (MAX=2).
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME_DIR = path.resolve((process.env.AGENT_SYSTEM_HOME || '').trim() || os.homedir());
const HOME_CACHE_KEY = crypto.createHash('sha1').update(process.platform === 'win32' ? HOME_DIR.toLowerCase() : HOME_DIR).digest('hex').slice(0, 12);
const SKILLS = path.join(HOME_DIR, '.agents', 'skills');
const TMP_ROOT = path.join(os.tmpdir(), 'agent-skill-router', HOME_CACHE_KEY);
const CACHE_FILE = path.join(TMP_ROOT, 'index-v5.json');
const WS_CACHE_DIR = path.join(TMP_ROOT, 'ws-cache');
const SESSION_DIR = path.join(TMP_ROOT, 'sessions');
const PRUNE_MARKER = path.join(TMP_ROOT, '.last-prune');
const CACHE_VERSION = 6;
const CACHE_SCHEMA = 4;
const CACHE_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const MAX = 2;

const EXTRA_GLOBAL_ROOTS = [
  path.join(HOME_DIR, '.claude', 'skills', 'synced'),
  path.join(HOME_DIR, '.claude', 'plugins', 'cache'),
  path.join(HOME_DIR, '.codex', 'skills'),
  path.join(HOME_DIR, '.codex', 'plugins', 'cache'),
  path.join(HOME_DIR, '.gemini', 'config', 'plugins'),
  path.join(HOME_DIR, '.gemini', 'antigravity-cli', 'builtin', 'skills'),
];

const IGNORE_DIRS = new Set(['node_modules', '.git', '.staging', '.trash']);

const OPTIONAL_RULE_SKILLS = new Set([
  'ast-grep',
  'code-review-graph',
  'fastmcp',
  'windows-powershell-engineering',
  'mcp-server-engineering',
  'terraform-cloud-iac',
  'agent-evals-harness',
  'git-worktrees-stacked-prs',
]);

const CONFLICT_GROUPS = [
  ['full-send', 'full-stop'],
  ['catch-up', 'ketchup', 'ketchup-video', 'recall'],
  ['council', 'sol-loop', 'interrogate', 'arena', 'swarm'],
  ['create-verification-skill', 'maintain-verification-skill'],
  ['create-formal-verification-skill', 'maintain-formal-verification-skill', 'statechart'],
  ['impeccable', 'emil-design-eng', 'design-taste-frontend', 'design-taste-frontend-v1', 'high-end-visual-design', 'minimalist-ui', 'industrial-brutalist-ui', 'apple-design', 'gpt-taste', 'stitch-design-taste', 'redesign-existing-projects'],
  ['code-review', 'coderabbit-review', 'caveman-review', 'ponytail-review'],
  ['diagnosing-bugs', 'surgical-patch'],
  ['grilling', 'grill-with-docs'],
  ['handoff', 'claude-handoff'],
  ['find-security-vulnerabilities-in-code', 'owasp-top-10-testing', 'api-security-testing', 'application-security-testing', 'web-app-penetration-testing', 'penetration-testing-with-strix', 'managed-pentesting-with-strix'],
  ['writing-for-agents', 'writing-great-skills', 'skill-creator'],
  ['mcp-server-engineering', 'fastmcp'],
];

const GROUP_OF = new Map();
CONFLICT_GROUPS.forEach((group, idx) => {
  for (const name of group) GROUP_OF.set(name, idx);
});

// Intent gates applied only to BM25 fuzzy matches (explicit mentions & rules bypass these).
const AUTO_INTENT = {
  'complete-milestone': /\bmilestones?\b/i,
  'weekly-review-planning': /\bweekly (?:review|planning)\b/i,
  'competitor-news-monitor': /\b(?:news|monitor|track|alerts?)\b/i,
  'figma-create-new-file': /\bfigma\b/i,
  undo: /\b(undo|revert|roll back)\b/i,
  'tdd': /\b(tdd|test[- ]driven|test[- ]first|red[- ]green|regression test)\b/i,
  'full-send': /\bfull[- ]send\b/i,
  'full-stop': /\bfull[- ]stop\b/i,
  'arena': /\barena\b/i,
  'automate-me': /\bautomate[- ]me\b/i,
  'bro': /\bbro\b/i,
  'correct': /\bcorrect\b/i,
  'figure-it-out': /\bfigure[- ]it[- ]out\b/i,
  'in-your-own-words': /\bin[- ]your[- ]own[- ]words\b/i,
  'interrogate': /\binterrogate\b/i,
  'ketchup-video': /\bketchup[- ]video\b/i,
  'no-comments': /\bno[- ]comments\b/i,
  'no-prose': /\bno[- ]prose\b/i,
  'poteto-help': /\bpoteto[- ]help\b/i,
  'poteto-mode': /\bpoteto[- ]mode\b/i,
  'principle-attack-the-premise': /\bprinciple[- ]attack[- ]the[- ]premise\b/i,
  'principle-boundary-discipline': /\bprinciple[- ]boundary[- ]discipline\b/i,
  'principle-build-the-lever': /\bprinciple[- ]build[- ]the[- ]lever\b/i,
  'principle-encode-lessons-in-structure': /\bprinciple[- ]encode[- ]lessons[- ]in[- ]structure\b/i,
  'principle-exhaust-the-design-space': /\bprinciple[- ]exhaust[- ]the[- ]design[- ]space\b/i,
  'principle-experience-first': /\bprinciple[- ]experience[- ]first\b/i,
  'principle-explain-the-number': /\bprinciple[- ]explain[- ]the[- ]number\b/i,
  'principle-fix-root-causes': /\bprinciple[- ]fix[- ]root[- ]causes\b/i,
  'principle-foundational-thinking': /\bprinciple[- ]foundational[- ]thinking\b/i,
  'principle-guard-the-context-window': /\bprinciple[- ]guard[- ]the[- ]context[- ]window\b/i,
  'principle-laziness-protocol': /\bprinciple[- ]laziness[- ]protocol\b/i,
  'principle-make-operations-idempotent': /\bprinciple[- ]make[- ]operations[- ]idempotent\b/i,
  'principle-migrate-callers-then-delete-legacy-apis': /\bprinciple[- ]migrate[- ]callers[- ]then[- ]delete[- ]legacy[- ]apis\b/i,
  'principle-minimize-reader-load': /\bprinciple[- ]minimize[- ]reader[- ]load\b/i,
  'principle-model-the-domain': /\bprinciple[- ]model[- ]the[- ]domain\b/i,
  'principle-never-block-on-the-human': /\bprinciple[- ]never[- ]block[- ]on[- ]the[- ]human\b/i,
  'principle-outcome-oriented-execution': /\bprinciple[- ]outcome[- ]oriented[- ]execution\b/i,
  'principle-prove-it-works': /\bprinciple[- ]prove[- ]it[- ]works\b/i,
  'principle-redesign-from-first-principles': /\bprinciple[- ]redesign[- ]from[- ]first[- ]principles\b/i,
  'principle-separate-before-serializing-shared-state': /\bprinciple[- ]separate[- ]before[- ]serializing[- ]shared[- ]state\b/i,
  'principle-sequence-verifiable-units': /\bprinciple[- ]sequence[- ]verifiable[- ]units\b/i,
  'principle-subtract-before-you-add': /\bprinciple[- ]subtract[- ]before[- ]you[- ]add\b/i,
  'principle-test-behavior-not-implementation': /\bprinciple[- ]test[- ]behavior[- ]not[- ]implementation\b/i,
  'principle-type-system-discipline': /\bprinciple[- ]type[- ]system[- ]discipline\b/i,
  'recall': /\brecall\b/i,
  'reflect': /\breflect\b/i,
  'reframe': /\breframe\b/i,
  'setup-pstack': /\bsetup[- ]pstack\b/i,
  'show-me-your-work': /\bshow[- ]me[- ]your[- ]work\b/i,
  'swarm': /\bswarm\b/i,
  'reproduce-and-fix-issues': /\breproduce[- ]and[- ]fix[- ]issues\b/i,
  'setup-benny': /\bsetup[- ]benny\b/i,
  'triage-issue-reports': /\btriage[- ]issue[- ]reports\b/i,
  'catch-up': /\bcatch (me )?up\b/i,
  'ketchup': /\bketchup\b/i,
  'babysit-pr': /\b(watch|monitor|babysit)\b.*\b(pr|pull request)\b/i,
  'takeover': /\b(take over|takeover)\b/i,
  'modernize': /\bmoderniz\w*\b.*\b(pr|pull request|branch)\b|\brebase (?:(?:a|the|this|my|our) )?(?:pr|pull request)s?\b/i,
  'how': /\b(how does|how do|walkthrough|ownership|layering)\b/i,
  'technical-writing': /\b(technical writing|diataxis|developer documentation)\b/i,
  'typescript-best-practices': /\btypescript best practices\b/i,
  'benchmark-checklist': /\b(benchmark|speedup|performance measurement)\b/i,
  'full-output-enforcement': /\b(complete|full|entire|unabridged) (code|implementation|files?)\b|\b(no|without) (placeholders?|truncation)\b/i,
  'analyze-data-quality': /\b(data(set)?s?|csv|parquet|queries|dashboards?|analytics|metrics)\b/i,
  'validate-data': /\b(data(set)?s?|analysis|analytics|calculations?|methodology|metrics|statistics)\b/i,
  'create-data-context': /\b(semantic layer|data context|analytics|datasets?|metrics|warehouse)\b/i,
  'caveman-optimize': /\bcaveman\b/i,
  'sol-loop': /\bsol[- ]loop\b/i,
  'gpt-taste': /\b(frontend|front-end|ui|ux|website|landing page|gsap|visual design)\b/i,
  'gather-business-context': /\b(business|product|stakeholders?|revenue|customers?|analytics|organisation|organization)\b/i,
  'repomix': /\b(pack|bundle|compress|export|combine)\b.*\b(repo|repository|codebase|source)\b|\b(repo|repository|codebase|source)\b.*\b(pack|bundle|compress|export|combine)\b/i,
  'design-taste-frontend': /\b(landing page|portfolio|redesign|frontend|front-end|ui)\b/i,
  'design-taste-frontend-v1': /\b(landing page|portfolio|redesign|frontend|front-end|ui)\b/i,
  'apple-design': /\b(apple design|apple-style|ios style|fluid motion)\b/i,
  'minimalist-ui': /\b(minimalist|editorial)\b.*\b(ui|bento|layout|design|page|site)\b|\bbento grid\b/i,
  'industrial-brutalist-ui': /\b(brutalist|swiss typograph|terminal aesthetic)\b/i,
  'high-end-visual-design': /\b(visual design|agency design|landing page)\b/i,
  'redesign-existing-projects': /\b(redesign existing|audit current design|upgrade existing website)\b/i,
  'stitch-design-taste': /\b(stitch|design\.md)\b/i,
  'build-report': /\b(analytical report|executive report|business report)\b/i,
  'product-business-analysis': /\b(product analysis|business analysis|cohort|funnel|retention)\b/i,
  'image-to-code': /\b(image to code|screenshot to code|mockup to code)\b/i,
  'imagegen-frontend-web': /\b(imagegen|generate.*web.*image|hero visual)\b/i,
  'imagegen-frontend-mobile': /\b(imagegen|mobile screen concept)\b/i,
  'api-design': /\b(rest ?api|graphql|grpc|openapi|swagger|webhook|idempotenc|rate limit|pagination|versioning|rfc ?9457)\b/i,
  'appsec-auth': /\b(oauth2?|oidc|jwt|rbac|abac|authn|authz|authentication|authorization|csrf|xss|sqli|ssrf|idor|bola|session security|password hash\w*|security harden\w*|input sanitiz\w*|csp header)\b/i,
  'database-engineering': /\b(postgres\w*|mysql|sqlite|mongodb|sql quer\w*|explain analyze|query plan|n\+1|database index\w*|composite index|connection pool\w*|transaction isolation|deadlock|rls policy|schema design|slow quer\w*)\b/i,
  'system-design': /\b(system design|distributed system\w*|message queue|kafka|rabbitmq|sqs|event[- ]driven|outbox pattern|redis cach\w*|cache invalidat\w*|backpressure|sharding|load balanc\w*|scal(e|ing) architecture)\b/i,
  'testing-engineering': /\b(e2e test\w*|playwright|cypress|integration test\w*|contract test\w*|unit test\w* strategy|test suite|flaky test\w*|mocking strategy|vitest|jest|pytest)\b/i,
  'devops-cicd': /\b(dockerfile|docker compose|containeriz\w*|kubernetes|k8s|helm chart|terraform|iac\b|github actions?|ci\/?cd|deployment pipeline|zero[- ]downtime deploy\w*)\b/i,
  'performance-engineering': /\b(profil(e|ing)|flamegraph|memory leak|cpu spike|benchmark\w*|core web vitals|lcp|cls|inp|bundle size|tree[- ]?shak\w*|load test\w*|latency bottleneck|perf(ormance)? optimiz\w*)\b/i,
  'observability-incidents': /\b(opentelemetry|otel|distributed trac\w*|structured log\w*|prometheus|grafana|slo|sli|alerting|incident (response|triage)|outage)\b/i,
  'resilience-patterns': /\b(circuit breaker|exponential backoff|retry logic|retry policy|jitter|dead[- ]letter|dlq|graceful shutdown|bulkhead|fault toleran\w*|resilien\w*)\b/i,
  'typescript-react-node': /\b(typescript strict|discriminated union|react (re-?render|hook|state|server component|rsc)|next\.?js|tanstack query|zustand|node\.?js stream|event loop block\w*)\b/i,
  'python-engineering': /\b(fastapi|django|pydantic|asyncio|pyproject\.toml|python (typing|packaging|async))\b/i,
  'go-engineering': /\b(golang|goroutine|go channel|pprof|go test -race|idiomatic go|go\.mod)\b/i,
  'rust-engineering': /\b(rust borrow|lifetime error|tokio|cargo clippy|unsafe rust|thiserror|anyhow|rust ownership)\b/i,
  'accessibility-a11y': /\b(a11y|wcag|accessibility|screen reader|aria[- ]|keyboard nav\w*|focus trap|color contrast)\b/i,
  'git-release-workflow': /\b(git bisect|interactive rebase|cherry[- ]pick|semver|release (process|notes|automation)|changelog|feature flag|rollback plan)\b/i,
  'git-guardrails-claude-code': /\b(git guardrail|block dangerous git|pretooluse.*git)\b/i,
  'ai-llm-engineering': /\b(rag pipeline|vector (db|search)|llm eval\w*|structured output|tool calling|prompt (caching|injection|engineering)|embedding\w*|agent (architecture|loop|eval))\b/i,
  'technical-docs': /\b(adr\b|architecture decision|runbook|openapi|migration guide|readme)\b/i,
  'monorepo-build-tooling': /\b(monorepo|turborepo|nx|pnpm workspace|bundler|vite|webpack|esbuild|tree[- ]?shak|circular)\b/i,
  'mobile-engineering': /\b(react native|expo\b|mobile app|ios and android|deep link\w*|flashlist|flatlist|offline[- ]first mobile|eas build)\b/i,
  'networking-protocols': /\b(cors|websocket|sse\b|server[- ]sent events|tls|ssl cert|nginx|caddy|reverse proxy|http\/[23]|dns|502|504|econnreset|gateway timeout)\b/i,
  // Rogue legacy skills gated tightly so generic terms never hijack engineering prompts
  'writing-shape': /\b(article|essay|draft|prose|newsletter)\b.*\b(shape|paragraph|structure)\b/i,
  'writing-beats': /\b(article|essay|story|narrative)\b.*\bbeats?\b/i,
  'writing-fragments': /\b(article|essay|draft)\b.*\bfragments?\b/i,
  'edit-article': /\b(edit|rewrite|tighten)\b.*\b(article|essay|post|blog)\b/i,
  'loop-me': /\bloop[- ]me\b|\bspecs? for the workflows?\b/i,
  'wayfinder': /\bwayfinder\b|\bdecision tree\b.*\bsessions?\b/i,
  'scaffold-exercises': /\bscaffold[- ]exercises\b|\bexercises?\b.*\b(problems|solutions|explainers)\b/i,
  'teach': /\bteach (me|the user)\b.*\b(skill|concept)\b/i,
  'wizard': /\binteractive bash wizard\b/i,
  'wait-what': /\bre-?pitch\b|\bwait[- ]what\b/i,
  'request-refactor-plan': /\brefactor plan\b|\brequest[- ]refactor[- ]plan\b/i,
  'publish-artifact-to-sites': /\bpublish\b.*\b(artifact|dashboard|report)\b.*\bsites?\b/i,
  'agent-browser': /\b(cdp|agent-browser|headless browser|browser automation)\b/i,
  'duckdb': /\b(duckdb|parquet|csv query|sql on csv)\b/i,
  'caveman-commit': /\bcommit message\b|\bcaveman[- ]commit\b/i,
  'setup-pre-commit': /\b(pre-commit|husky|lint-staged)\b/i,
  'penetration-testing-with-strix': /\b(strix|pentest|penetration test)\b/i,
  'managed-pentesting-with-strix': /\b(strix|pentest|penetration test)\b/i,
  'web-app-penetration-testing': /\b(pentest|penetration test|black-box)\b/i,
  'api-security-testing': /\b(strix|pentest|security-test.*api)\b/i,
  'application-security-testing': /\b(strix|appsec pentest|application security testing)\b/i,
  'fix-security-vulnerabilities-with-strix': /\bstrix\b/i,
  'stripe-apps': /\bstripe app\b/i,
  'stripe-best-practices': /\bstripe\b/i,
  'stripe-directory': /\bstripe directory\b/i,
  'stripe-docs': /\bstripe\b/i,
  'stripe-projects': /\bstripe projects?\b/i,
  'upgrade-stripe': /\bupgrade stripe\b/i,
  'connect-recommend': /\bstripe connect\b/i,
  'connect-required-verification-information': /\bstripe connect\b/i,
  'leaving-pr-comments': /\b(leaving|post|write)\b.*\bpr comments?\b/i,
  'implement': /\bimplement[- ]spec\b|\bset of tickets\b/i,
  'implement-spec': /\bimplement[- ]spec\b|\bimplement a spec\b/i,
  'prototype': /\bthrowaway prototype\b/i,
  'research': /\bprimary sources\b.*\bresearch\b|\bresearch\b.*\bprimary sources\b/i,
  'qa': /\bqa session\b|\binteractive qa\b/i,
  'triage': /\btriage\b.*\b(issues?|prs?)\b/i,
  'retro': /\bretrospective\b/i,
  'why': /\bdesign rationale\b|\bpostmortem\b/i,
  'sharpen': /\bsharpen\b.*\bprompt\b/i,
  'council': /\bcouncil\b/i,
  'animate-expo': /\b(animat\w+|motion|transition|reanimated|gesture|spring|keyframe)\b/i,
  'animate': /\b(animat\w+|motion|transition|gsap|framer|micro-?interaction|spring|keyframe)\b/i,
  'review-animations': /\b(animat\w+|motion|transition|gsap|framer|micro-?interaction)\b/i,
  'setup-ts-deep-modules': /\b(dependency-cruiser|deep modules?)\b/i,
  'windows-powershell-engineering': /\b(powershell|pwsh|pester|cmdlet\w*|executionpolicy|windows (?:registry|service|scheduled task))\b|\.(?:ps1|psm1)\b|(?:^|[\s(`])\$lastexitcode\b/i,
  'mcp-server-engineering': /\b(mcp server\w*|model context protocol|@modelcontextprotocol|mcp[- ](?:tool\w*|resource\w*|transport|inspector))\b/i,
  'fastmcp': /\b(fastmcp|gofastmcp|python.*mcp)\b|(?:^|[\s(`])@mcp\./i,
  'terraform-cloud-iac': /\b(terraform|opentofu|terragrunt|tfstate|state lock\w*|remote backend|hcl\b|hcp terraform|infrastructure as code|cloud iac|aws cdk|pulumi)\b|\.tfvars?\b/i,
  'agent-evals-harness': /\b(eval(?:uation)? harness|agent eval\w*|llm eval\w*|golden (?:dataset|eval|set)|llm[- ]as[- ](?:a[- ])?judge|pass[@^]k|trajectory eval\w*|eval (?:suite|rubric|grader)|promptfoo|braintrust|inspect[- ]ai|ragas|deepeval)\b/i,
  'git-worktrees-stacked-prs': /\b(git worktrees?|worktree|stacked prs?|stacked pull requests?|pr stack\w*|stacked branch\w*|update-refs)\b/i,
  'ast-grep': /\b(ast[- ]?grep|sgconfig\.ya?ml|structural (?:code )?(?:search|rewrite)|ast[- ]aware|codemod\w*)\b/i,
  'code-review-graph': /\b(code[- ]review[- ]graph|callers_of|callees_of|tests_for|importers_of)\b|(?:^|[\s/\\`])\.code-review-graph\b/i,
};

const GENERIC_NAME_WORDS = new Set((
  'shape loop request publish commit edit browser teach wait why how implement research prototype ' +
  'wizard connect upgrade leaving comment metric report data design test review plan build api ' +
  'code error log json url app web site sites page service order list table form modal button query ' +
  'cache state event stream queue check verify setup config manage create find pick ask run move ' +
  'pack trim cut fix add show make fast lean safe file write read mobile docs git sql auth ' +
  'index theme plugin coverage extract generate migrate migration correct remember recall reflect ' +
  'reframe promote morning pets documents presentations spreadsheets automation conversations ' +
  'visualize triage handoff retro modernize animate architect arena bro council grilling ' +
  'interrogate ketchup sharpen swarm takeover brainstorming qa pr pw ' +
  'accelerate autonomous blackbox box canvas capture cleanup clip codex debug dogfood explore ' +
  'forensics godmode guidance health help import inbox instructor judge manager maps next ' +
  'obsidian onboard opencode outlines phase pretext progress quick settings ship shop sketch ' +
  'slime spike stats stocks surface telephony thread undo update watchers workspace workstreams'
).split(' '));

function normSkillName(name) {
  return String(name || '').toLowerCase().replace(/[_\s]+/g, '-');
}

function isGenericSingleWord(name) {
  return !name.includes('-') && !name.includes('_') && (name.length <= 2 || GENERIC_NAME_WORDS.has(name.toLowerCase()));
}

function isSkipped(/* name, host */) {
  return false;
}

// Weighted multi-signal rules: [regex, skills, weight]. Higher weights reflect higher specificity.
const WEIGHTED_RULES = [
  [AUTO_INTENT['full-output-enforcement'], ['full-output-enforcement'], 16],
  [/\b(?:add|build|create|design) (?:a |the )?dashboard\b/i, ['build-dashboard'], 16],
  [/\b(?:write|draft|create) (?:a |the )?spec(?:ification)?\b/i, ['to-spec'], 16],
  [AUTO_INTENT.modernize, ['modernize'], 18],
  [/\bfull send\b/i, ['full-send'], 20],
  [/\bfull stop\b/i, ['full-stop'], 21],
  [/\b(watch|monitor|babysit)\b.*\b(pr|pull request)\b/i, ['babysit-pr'], 18],
  [/\b(take over|takeover)\b.*\b(pr|pull request|branch|thread)\b/i, ['takeover'], 18],
  [/\bcatch (me )?up\b/i, ['catch-up'], 18],
  [/\bketchup\b/i, ['ketchup'], 18],
  [/\bteach me (this|about|how)|\bexplain this (change|subsystem)\b/i, ['teach'], 17],
  // Stripe (specific intents outweigh bare mention)
  [/\bstripe\b.*\b(docs?|documentation|reference|api ref)\b/i, ['stripe-docs'], 16],
  [/\bstripe\b.*\b(checkout|payment|billing|connect|webhook|subscription|sdk|api|integrat\w*|upgrade|cli|project|app)\b|\b(checkout|payment|billing|connect|subscription|integrat\w*)\b.*\bstripe\b/i, ['stripe-best-practices'], 15],
  [/\bstripe\b/i, ['stripe-best-practices'], 10],

  // Token & context optimization
  [/\b(token|context)\s+(saving|budget|overhead|optimi[sz]\w*|reduc\w*|cut\w*|bloat)\b|\b(save|reduce|cut|optimi[sz]\w*)\b.*\b(tokens?|context)\b/i, ['token-saver-workflow'], 14],

  // Security & Auth
  [/\b(pentest\w*|penetration test\w*|owasp|vulnerabilit\w+|security (scan|test|audit)\w*)\b/i, ['find-security-vulnerabilities-in-code', 'owasp-top-10-testing'], 16],
  [/\b(oauth2?|oidc|jwt|rbac|abac|authn|authz|authentication|authorization|csrf|xss|sqli|sql injection|command injection|ssrf|idor|bola|session security|password hash\w*|security harden\w*|input sanitiz\w*|csp header)\b/i, ['appsec-auth'], 15],
  [/\b(other (user|tenant|account)s?\b.*\b(read|access|view|data|invoice|changing)|cross[- ]tenant|broken access|privilege escalation)\b/i, ['appsec-auth'], 15],

  // Git, PRs & CI
  [/\bmerge conflicts?\b|\brebase conflicts?\b/i, ['resolving-merge-conflicts'], 18],
  [/\b(ci|github actions?|workflow run|pipeline) (is |are )?(fail\w*|broken|red)\b|\bfix (the )?ci\b/i, ['github'], 18],
  [/\b(pr|review) (comments?|threads?|feedback)\b/i, ['gh-address-comments'], 16],
  [/\b(open|file|create|raise|make) (a |the |my )?(pr|pull request)\b/i, ['file-pr'], 16],
  [/\bcommit message\b|\bwrite (a |the )?commit\b/i, ['caveman-commit'], 15],
  [/\b(git bisect|(which|what) commit broke|find\b.*\bcommit\b.*\bbroke|interactive rebase|cherry[- ]pick|semver|release (process|notes|automation)|changelog|feature flag|rollback plan)\b/i, ['git-release-workflow'], 15],
  [/\b(git worktrees?|worktree (?:add|list|prune|remove|cleanup|isolation)|stacked prs?|stacked pull requests?|pr stack\w*|stacked branch\w*|rebase --update-refs|update-refs|graphite\b.*\b(?:stack|pr)|gh[- ]stack)\b/i, ['git-worktrees-stacked-prs'], 17],

  // Architecture, review, prompts & workflows
  [/\b(ast[- ]?grep|sgconfig\.ya?ml|structural (?:code )?(?:search|rewrite|pattern|lint)|ast[- ]aware (?:search|rewrite|codemod)|codemod\w*)\b/i, ['ast-grep'], 17],
  [/\b(code[- ]review[- ]graph|crg\b.*\b(?:graph|query|impact|review|build|update|repo)|callers_of|callees_of|tests_for|inheritors_of|importers_of|(?:ast|tree[- ]sitter|dependency) (?:knowledge )?graph|ai-workflow graph sync)\b|(?:^|[\s/\\`])\.code-review-graph\b/i, ['code-review-graph'], 17],
  [/\bcouncil\b/i, ['council'], 16],
  [/\bwhy (was|were|is|are|did|does|do) (this|that|it|we|they|the)\b.*\b(built|designed|written|chosen|picked|added|done|way|like this)\b|\bdesign rationale\b|\bpostmortem\b/i, ['why'], 15],
  [/\bblast radius\b|\bwhat (could|would|might|will) (this|it|the change)\b.*\bbreak\b|\bbreak (anything|something) else\b/i, ['blast-radius'], 15],
  [/\b(sketch|design) (the )?(types|signatures|interfaces?|module structure)\b|\bbefore (writing|any) code\b/i, ['architect'], 15],
  [/\b(sharpen|deepen|improve|rewrite) (my |this |the )?prompt\b/i, ['sharpen'], 15],
  [/\b(ai tells|sounds? (like )?ai|de-?slop|unslop)\b/i, ['unslop', 'humanizer'], 16],
  [/\bsol[- ]loop\b/i, ['sol-loop'], 16],
  [/\b(compress|shrink|trim|slim)\w*\b.*\b(claude\.md|agents\.md|memory file|prompt file|todo list|instructions?)|\b(claude\.md|agents\.md|memory file)\b.*\b(compress|shrink|trim|slim|too long)/i, ['caveman-compress'], 16],

  // Core Software Engineering domains + symptom patterns
  [/\b(schema|database|db|data|api) migration\b|\bmigrate (the )?(schema|database|db)\b/i, ['migration'], 16],
  [/\b(postgres\w*|mysql|sqlite|mongodb|sql quer\w*|explain analyze|query plan|n\+1|database index\w*|composite index|connection pool\w*|transaction isolation|deadlock|rls policy|schema design|slow quer\w*|missing index)\b/i, ['database-engineering'], 15],
  [/\bquer(y|ies)\b.*\b(takes? \d|million rows|seq scan|full table scan|timeout|slow)\b/i, ['database-engineering'], 15],
  [/\b(rest ?api|graphql|grpc|openapi|swagger|webhook\w*|idempotenc\w*|rate limit\w*|api contract|api design|api version\w*|pagination|cursor[- ]?pag\w*|rfc ?9457)\b/i, ['api-design'], 15],
  [/\b(inconsistent error shapes?|endpoints?\b.*\b(error shapes?|response shapes?|cursor|pagin\w*|version|contract))\b/i, ['api-design'], 15],
  [/\b(system design|distributed system\w*|message queue|kafka|rabbitmq|sqs|event[- ]driven|outbox pattern|dual writes?|publish\w* events? reliably|redis cach\w*|cache invalidat\w*|cache stampede|backpressure|load shedding|sharding|load balanc\w*|scal(e|ing) architecture|distributed lock)\b/i, ['system-design'], 15],
  [/\b(circuit breaker|exponential backoff|retry logic|retry policy|jitter|dead[- ]letter|dlq|graceful shutdown|bulkhead|fault toleran\w*|resilien\w*)\b/i, ['resilience-patterns'], 16],
  [/\b(traffic spikes?\b.*\b(crash\w*|timeout|fail\w*)|downstream\b.*\b(times? out|timeout|fail\w*|down)|(crash\w*|fail\w*)\b.*\b(traffic spikes?|downstream\b.*\btimes? out))\b/i, ['resilience-patterns'], 16],
  [/\b(dockerfile|docker compose|docker image|container image|containeriz\w*|runs? as root|non-root|kubernetes|k8s|helm chart|github actions?|ci\/?cd|deployment pipeline|zero[- ]downtime deploy\w*)\b/i, ['devops-cicd'], 15],
  [/\b(terraform|opentofu|terragrunt|tfstate|state lock\w*|remote backend|hcl\b|hcp terraform|terraform cloud|infrastructure as code|cloud iac|aws cdk|pulumi)\b|\.tfvars?\b/i, ['terraform-cloud-iac'], 17],
  [/\b(terraform|iac\b)\b/i, ['devops-cicd'], 12],
  [/\b(powershell|pwsh|pester|cmdlet\w*|executionpolicy|set-executionpolicy|get-ciminstance|register-scheduledtask|winget|windows (?:service|registry|scheduled task|path quoting)|pscustomobject)\b|\.(?:ps1|psm1)\b|(?:^|[\s(`])\$lastexitcode\b/i, ['windows-powershell-engineering'], 16],
  [/\b(fastmcp|gofastmcp)\b|(?:^|[\s(`])@mcp\.(?:tool|resource|prompt)\b|\bpython\b.*\bmcp server\b|\bmcp server\b.*\bpython\b/i, ['fastmcp'], 20],
  [/\b(mcp server\w*|model context protocol|mcp[- ](?:tool\w*|resource\w*|prompt\w*|transport|inspector|client|auth)|streamable[- ]http\b.*\bmcp\b|\bmcp\b.*\b(?:stdio|streamable[- ]http|json-rpc|tool schema\w*|server))\b|(?:^|[\s(`])@modelcontextprotocol\/sdk\b/i, ['mcp-server-engineering'], 16],
  [/\b(eval(?:uation)? harness|agent eval\w*|llm eval\w*|golden (?:dataset|eval|set)|llm[- ]as[- ](?:a[- ])?judge|pass[@^]k|trajectory eval\w*|tool[- ]call eval\w*|eval (?:suite|dataset|benchmark|rubric|grader|pipeline)|promptfoo|braintrust|inspect[- ]ai|ragas|deepeval)\b/i, ['agent-evals-harness'], 17],
  [/\b(profil(e|ing)|flamegraph|memory leak|cpu spike|benchmark\w*|core web vitals|lcp|cls|inp|lighthouse|page jumps?|layout shift|bundle size|tree[- ]?shak\w*|load test\w*|latency bottleneck|perf(ormance)? optimiz\w*|p9[59] latency)\b/i, ['performance-engineering'], 15],
  [/\b(opentelemetry|otel|distributed trac\w*|structured log\w*|json logs?|(request|correlation|trace) ids?|trace (failures?|requests?) across|prometheus|grafana|slo|sli|alerting|incident (response|triage)|outage)\b/i, ['observability-incidents'], 15],
  [/\b(tdd|test-first|test first|red-green)\b/i, ['tdd'], 16],
  [/\b(e2e test\w*|playwright|cypress|integration test\w*|contract test\w*|unit test\w* strategy|test suite|flaky test\w*|tests? (randomly|intermittently) fail|mocking strategy|vitest|jest|pytest|shared\b.*\b(db|database|global)\b.*\btest|test\b.*\b(settimeout|shared\b.*\bdb))\b/i, ['testing-engineering'], 15],
  [/\b(a11y|wcag|accessibility|screen readers?|aria[- ]|keyboard nav\w*|focus trap|focus ring|focus[- ]visible|color contrast|tab order)\b/i, ['accessibility-a11y'], 15],
  [/\b(cors|preflight|access-control-allow|websocket|sse\b|server[- ]sent events|tls|ssl cert|nginx|caddy|reverse proxy|http\/[23]|dns|502|504|econnreset|gateway timeout|keep[- ]alive)\b/i, ['networking-protocols'], 15],
  [/\b(typescript strict|discriminated union|useeffect|usememo|usecallback|react (re-?render|hook|state|component\b.*\b(refetch|infinite loop|re-?render)|server component|rsc)|next\.?js|tanstack query|zustand|node\.?js stream|event loop block\w*)\b/i, ['typescript-react-node'], 15],
  [/\b(fastapi|django|pydantic|asyncio|pyproject\.toml|python (typing|packaging|async))\b/i, ['python-engineering'], 15],
  [/\b(golang|goroutine|go channel|pprof|go test -race|idiomatic go|go\.mod)\b/i, ['go-engineering'], 15],
  [/\b(rust borrow|lifetime error|tokio|cargo clippy|unsafe rust|thiserror|anyhow|rust ownership)\b/i, ['rust-engineering'], 15],
  [/\b(react native|expo\b)\b.*\banimat\w+|\banimat\w+.*\b(react native|expo\b)\b/i, ['animate-expo'], 18],
  [/\b(react native|expo\b|mobile app|ios and android|deep link\w*|flashlist|flatlist|offline[- ]first mobile|eas build)\b/i, ['mobile-engineering'], 15],
  [/\b((freez\w*|jank|lag|scroll\w*)\b.*\b(android|ios|mobile)|(android|ios|mobile)\b.*\b(freez\w*|jank|scroll\w*|offline|permission))\b/i, ['mobile-engineering'], 15],
  [/\b(swift|swiftui|ios app)\b/i, ['write-swift'], 15],
  [/\b(rag pipeline|vector (db|search)|llm eval\w*|structured output|tool calling|prompt (caching|injection|engineering)|embedding\w*|agent (architecture|loop|eval))\b/i, ['ai-llm-engineering'], 15],
  [/\b(llm\b.*\b(valid json|json|schema|eval|cases)|(valid|structured) json\b.*\b(llm|model|gpt|claude|gemini))\b/i, ['ai-llm-engineering'], 15],
  [/\b(monorepo|turborepo|nx workspace|pnpm workspace|circular dependenc\w*|duplicate\b.*\b(versions?|packages?|react)\b.*\b(packages?|workspace|pnpm|npm|yarn)|peer dependenc\w*|lockfile|vite config|webpack|esbuild|upgrade dependenc\w*)\b/i, ['monorepo-build-tooling'], 15],
  [/\b(adr\b|architecture decision record|runbook|api doc\w*|technical doc\w*|write (a |the )?readme)\b/i, ['technical-docs'], 15],

  // Specific UI styles beat generic UI catch-all within frontend-design conflict group
  [/\b(minimalist|editorial)\b.*\b(ui|bento|layout|design|page|site)\b|\bbento grid\b/i, ['minimalist-ui'], 18],
  [/\bapple[- ]?(style|design)\b/i, ['apple-design'], 18],
  [/\b(brutalist|swiss typograph\w*|terminal aesthetic)\b/i, ['industrial-brutalist-ui'], 18],
  [/\b(agency[- ]?grade|high[- ]end visual)\b/i, ['high-end-visual-design'], 16],
  [/\b(google )?stitch\b|\bdesign\.md\b/i, ['stitch-design-taste'], 18],
  [/\b(animat\w+|motion design|transitions?|gsap|framer motion|micro-?interactions?)\b/i, ['animate', 'review-animations'], 15],
  [/\b(front-?end|ui|ux|landing page|redesign\w*|web ?page|web ?site|hero section|tailwind|css|styling|responsive|design system|look and feel)\b/i, ['impeccable'], 10],

  // Diagnostics, refactoring, review & domain workflows
  [/\b(diagram|flowchart|sequence chart|swimlane|org chart|er model)\b/i, ['diagram-design'], 15],
  [/\b(debug\w*|diagnos\w+|flaky|intermittent\w*|root cause|regression|crash\w*|find out why)\b/i, ['diagnosing-bugs'], 13],
  [/\b(domain model\w*|ubiquitous language)\b/i, ['domain-modeling'], 15],
  [/\b(refactor\w*|restructur\w+)\b/i, ['safe-refactor'], 14],
  [/\breview (my |the |this )?(code|pr|diff|changes|branch|commit)\b|\bcode review\b/i, ['code-review'], 15],
  [/\b(kpis?|scorecard|wbr|mbr|qbr)\b/i, ['design-kpis', 'kpi-reporting'], 15],
  [/\b(csv|parquet|data quality)\b|(?<!golden |eval |evaluation |test )\bdataset\b/i, ['duckdb', 'analyze-data-quality'], 15],
  [/\b(charts?|plots?|data vi[sz]\w*|visuali[sz]e data)\b|(?<!code-review-|ast |knowledge |dependency |call |import |tree-sitter )\bgraphs?\b/i, ['visualize-data'], 15],
  [/\b(humani[sz]e|ai-sounding|sounds? like ai)\b/i, ['humanizer'], 15],
  [/\b(write|edit|create|improve) (a |the |my |this )?(skill|agents\.md|claude\.md)\b/i, ['writing-for-agents'], 16],
  [/\bgrill me\b|\bstress-test (my|this|the) (plan|idea|design)\b/i, ['grilling'], 16],
  [/\bobsidian\b/i, ['obsidian-vault'], 16],
  [/\bnotebook ?l+m\b|\bnlm\b|\byoutube (videos?|channel)\b/i, ['notebooklm'], 16],
  [/\bjupyter|\bipynb\b|\bnotebooks?\b(?! ?l+m\b)/i, ['jupyter-notebooks'], 15],
];

// Keep 'api' and 'build' out of STOP so API & build/CI skills match accurately.
const STOP = new Set(('a an the and or of to in on for with by from as at is are be been this that these those it its ' +
  'use used uses using when whenever user users ask asks asked say says said want wants need needs any all into via ' +
  'not no only also than then your you my me i we our us skill skills claude agent agents codex task tasks work ' +
  'help do does doing make makes get gets run like eg etc trigger triggers triggered before after over about out ' +
  'up so if can could will would should just new one two more most some such other each how what why which who ' +
  'there here them they their have has had was were please let lets ok okay thing things way ' +
  'add adds write writes create update fix change implement show set give turn current well don know ' +
  've already feature features project file files function code app step steps improve find').split(' '));

const RESTORE_E = /^(cach|migrat|optimiz|profil|rout|validat|paginat|rat|schedul|configur|integrat|authenticat|authoriz|generat|serializ|virtualiz|containeriz)$/;
const KEEP_TRAILING_S = /(ss|us|is|ops|gres|netes|js|ts)$|^(cors|https|tls|dns|aws|k8s|ios|css)$/;

function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 6 && w.endsWith('ation')) return w.slice(0, -5) + 'ate';
  for (const suf of ['ing', 'ed']) {
    if (w.length > suf.length + 3 && w.endsWith(suf)) {
      let s = w.slice(0, -suf.length);
      if (/([b-df-hj-np-tv-z])\1$/.test(s)) s = s.slice(0, -1);
      else if (RESTORE_E.test(s)) s += 'e';
      return s;
    }
  }
  if (w.length > 4 && /(sh|ch|x|z|ss)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !KEEP_TRAILING_S.test(w)) return w.slice(0, -1);
  return w;
}

function normalizeTech(text) {
  return text.toLowerCase()
    .replace(/\bci\/cd\b/g, 'cicd')
    .replace(/\bnext\.js\b/g, 'nextjs')
    .replace(/\bnode\.js\b/g, 'nodejs')
    .replace(/\breact\s+native\b/g, 'reactnative')
    .replace(/\bc\+\+/g, 'cpp')
    .replace(/\bc#/g, 'csharp')
    .replace(/\bk8s\b/g, 'kubernetes');
}

function tokens(text) {
  return (normalizeTech(text).match(/[a-z0-9][a-z0-9+#]*/g) || [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

function frontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return { fm: {}, fmChars: 0 };
  const out = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([\w-]+):\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2];
    if (/^[>|][-+]?$/.test(v)) {
      const buf = [];
      while (i + 1 < lines.length && /^(\s+\S|\s*$)/.test(lines[i + 1])) buf.push(lines[++i].trim());
      v = buf.join(' ');
    }
    out[kv[1]] = v.replace(/^['"]|['"]$/g, '').trim();
  }
  return { fm: out, fmChars: m[1].length };
}

function head(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(4096);
    return buf.toString('utf8', 0, fs.readSync(fd, buf, 0, 4096, 0));
  } finally { fs.closeSync(fd); }
}

function buildTf(terms) {
  const tf = {};
  for (let i = 0; i < terms.length; i++) {
    const t = terms[i];
    tf[t] = (Object.hasOwn(tf, t) ? tf[t] : 0) + 1;
  }
  return tf;
}

function compileExplicitRe(name) {
  const esc = escRegex(name.toLowerCase());
  if (name.includes('-') || name.includes('_')) {
    return new RegExp(`(?:^|[^a-z0-9_-])${esc}(?:[^a-z0-9_-]|$)`);
  }
  if (isGenericSingleWord(name)) {
    return new RegExp(`(?:^|[\\s(,])(?:\\/|\\$|@)${esc}(?:$|[\\s).,!?:;])|\\b${esc}\\s+skill\\b|\\bskill\\s+${esc}\\b`);
  }
  return new RegExp(`(?:^|[\\s(,])(?:\\/|\\$|@)${esc}(?:$|[\\s).,!?:;])|\\b(?:use|apply|run|with|via|enable|invoke|assign|using)\\s+(?:the\\s+)?${esc}\\b|\\b${esc}\\s+skill\\b|\\bskill\\s+${esc}\\b`);
}

function computeBm25Meta(autoDocs) {
  const N = autoDocs.length;
  if (!N) return { N: 0, avg: 1, idf: {}, nameDf: {} };
  let totalLen = 0;
  const df = {};
  const nameDf = {};
  for (const d of autoDocs) {
    totalLen += d.docLen;
    for (const t of Object.keys(d.tf)) {
      df[t] = (Object.hasOwn(df, t) ? df[t] : 0) + 1;
    }
    for (const t of d.nameSet) {
      nameDf[t] = (Object.hasOwn(nameDf, t) ? nameDf[t] : 0) + 1;
    }
  }
  const idf = {};
  for (const [t, n] of Object.entries(df)) {
    idf[t] = Math.log(1 + (N - n + 0.5) / (n + 0.5));
  }
  return { N, avg: totalLen / N, idf, nameDf };
}

function hydrateDoc(d) {
  const terms = d.terms || [];
  const aliases = Array.isArray(d.aliases) ? d.aliases : [];
  return {
    name: d.name,
    aliases,
    filePath: d.filePath,
    autoBm25: d.autoBm25 !== false,
    nameSet: new Set(d.nameToks),
    terms,
    tf: d.tf || buildTf(terms),
    docLen: d.docLen || terms.length,
    fmChars: d.fmChars || 0,
    bodyBytes: d.bodyBytes || 0,
    explicitRes: [d.name, ...aliases].map(compileExplicitRe),
  };
}

function computeFastSig(roots) {
  const parts = [`${CACHE_VERSION}:${CACHE_SCHEMA}`];
  for (const r of roots) {
    try {
      const st = fs.statSync(r);
      parts.push(`${Math.round(st.mtimeMs)}`);
    } catch {
      parts.push('0');
    }
  }
  return parts.join('|');
}

function collectSkillFilesFromRoot(rootDir, seenRealDirs, byName, opts = {}) {
  if (!rootDir || !fs.existsSync(rootDir)) return 0;
  let maxMtime = 0;
  const maxDepth = opts.maxDepth ?? 8;
  const preferFrontmatterName = Boolean(opts.preferFrontmatterName);
  const topLevelOnly = Boolean(opts.topLevelOnly);
  const autoBm25 = opts.autoBm25 !== undefined ? Boolean(opts.autoBm25) : true;
  const collectAliases = Boolean(opts.collectAliases);

  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let realDir;
    try { realDir = fs.realpathSync(dir); } catch { return; }
    if (seenRealDirs.has(realDir)) return;
    seenRealDirs.add(realDir);

    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const e of entries) {
      if (IGNORE_DIRS.has(e.name) || e.name.startsWith('.replaced-')) continue;
      if (topLevelOnly && depth === 0 && e.name.startsWith('_')) continue;
      const full = path.join(dir, e.name);
      if ((e.isFile() || e.isSymbolicLink()) && e.name.toLowerCase() === 'skill.md') {
        if (topLevelOnly && depth === 0) continue;
        try {
          const st = fs.statSync(full);
          if (!st.isFile()) continue;
          const dirName = path.basename(dir);
          let skillName = dirName;
          let parsed = null;
          if (preferFrontmatterName || collectAliases) {
            parsed = frontmatter(head(full));
            if (preferFrontmatterName && parsed.fm.name) skillName = parsed.fm.name;
          }
          const normKey = normSkillName(skillName);
          const aliasList = collectAliases && parsed?.fm.aliases
            ? parsed.fm.aliases.split(',').map(alias => alias.trim()).filter(Boolean)
            : [];
          if (collectAliases && parsed) {
            if (preferFrontmatterName && dirName && normSkillName(dirName) !== normKey) {
              aliasList.push(dirName);
            } else if (!preferFrontmatterName && parsed.fm.name && normSkillName(parsed.fm.name) !== normKey) {
              aliasList.push(parsed.fm.name);
            }
          }
          if (skillName && (!byName.has(normKey) ||
              (depth === 1 && byName.get(normKey)[1].startsWith(rootDir + path.sep) &&
               path.dirname(path.dirname(byName.get(normKey)[1])) !== rootDir))) {
            byName.set(normKey, [skillName, full, st.size, parsed, autoBm25, aliasList]);
            if (st.mtimeMs > maxMtime) maxMtime = st.mtimeMs;
          }
        } catch { /* ignore */ }
      } else if (depth < maxDepth && (e.isDirectory() || e.isSymbolicLink())) {
        try {
          if (fs.statSync(full).isDirectory()) walk(full, depth + 1);
        } catch { /* ignore */ }
      }
    }
  }

  walk(rootDir, 0);
  return maxMtime;
}

function resolveUniqueAliases(byName) {
  const claimedNorms = new Set(byName.keys());
  return [...byName.values()].map(([n, file, bodyBytes, parsed, autoBm25, aliasList]) => {
    const aliases = [];
    for (const a of (aliasList || [])) {
      const ak = normSkillName(a);
      if (!claimedNorms.has(ak)) {
        claimedNorms.add(ak);
        aliases.push(a);
      }
    }
    return [n, file, bodyBytes, parsed, autoBm25, aliases];
  });
}

function buildGlobalSkillDocs(dir = SKILLS, useCache = true) {
  const roots = dir === SKILLS ? [SKILLS, ...EXTRA_GLOBAL_ROOTS] : [dir];
  const fastSig = useCache && dir === SKILLS ? computeFastSig(roots) : '';
  let cached = null;
  if (useCache && dir === SKILLS) {
    try {
      cached = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      if (
        cached &&
        cached.version === CACHE_VERSION &&
        cached.schema === CACHE_SCHEMA &&
        cached.home === HOME_DIR &&
        cached.fastSig === fastSig &&
        typeof cached.builtAt === 'number' &&
        (Date.now() - cached.builtAt) < CACHE_TTL_MS &&
        Array.isArray(cached.docs)
      ) {
        const hydrated = cached.docs.map(hydrateDoc);
        if (cached.bm25Meta) hydrated._bm25Meta = cached.bm25Meta;
        return hydrated;
      }
    } catch { /* cache miss */ }
  }

  const seenRealDirs = new Set();
  const byName = new Map();
  let maxMtime = 0;
  for (let i = 0; i < roots.length; i++) {
    const isPrimary = i === 0;
    const m = collectSkillFilesFromRoot(roots[i], seenRealDirs, byName, {
      preferFrontmatterName: !isPrimary,
      maxDepth: isPrimary ? 1 : 7,
      topLevelOnly: isPrimary,
      autoBm25: isPrimary,
      collectAliases: isPrimary,
    });
    if (m > maxMtime) maxMtime = m;
  }
  const skillFiles = resolveUniqueAliases(byName).sort((a, b) => a[0].localeCompare(b[0]));
  const sig = `${CACHE_VERSION}:${CACHE_SCHEMA}:${skillFiles.length}:${Math.round(maxMtime)}:${crypto.createHash('sha1').update(skillFiles.map((x) => `${x[0]}:${x[1]}:${x[5].join(',')}`).join('\n')).digest('hex').slice(0, 12)}`;
  if (useCache && dir === SKILLS && cached && cached.schema === CACHE_SCHEMA && cached.home === HOME_DIR && cached.sig === sig && Array.isArray(cached.docs)) {
    try {
      cached.fastSig = fastSig;
      cached.builtAt = Date.now();
      fs.writeFileSync(CACHE_FILE, JSON.stringify(cached));
    } catch { /* non-fatal */ }
    const hydrated = cached.docs.map(hydrateDoc);
    if (cached.bm25Meta) hydrated._bm25Meta = cached.bm25Meta;
    return hydrated;
  }

  const docs = [];
  const rawDocs = [];
  for (const [n, file, bodyBytes, preParsed, autoBm25, aliases] of skillFiles) {
    let parsed = preParsed;
    if (!parsed) {
      try { parsed = frontmatter(head(file)); } catch (e) { process.stderr.write(`skill-router: ${n}: ${e.message}\n`); continue; }
    }
    const filePath = file.replace(/\\/g, '/');
    const nameToks = tokens(n.replace(/[-_]/g, ' '));
    const terms = [...nameToks, ...nameToks, ...nameToks, ...tokens(parsed.fm.description || '')];
    const tf = buildTf(terms);
    const docLen = terms.length;
    const explicitRes = [n, ...aliases].map(compileExplicitRe);
    docs.push({ name: n, aliases, filePath, autoBm25, nameSet: new Set(nameToks), terms, tf, docLen, fmChars: parsed.fmChars, bodyBytes, fm: parsed.fm, explicitRes });
    const rawDoc = { name: n, filePath, autoBm25, nameToks, terms, tf, docLen, fmChars: parsed.fmChars, bodyBytes };
    if (aliases.length) rawDoc.aliases = aliases;
    rawDocs.push(rawDoc);
  }
  const bm25Meta = computeBm25Meta(docs.filter((d) => d.autoBm25 !== false));
  docs._bm25Meta = bm25Meta;
  if (useCache && dir === SKILLS && rawDocs.length) {
    try {
      fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
      fs.writeFileSync(CACHE_FILE, JSON.stringify({
        version: CACHE_VERSION,
        schema: CACHE_SCHEMA,
        home: HOME_DIR,
        fastSig,
        builtAt: Date.now(),
        sig,
        bm25Meta,
        docs: rawDocs,
      }));
    } catch { /* non-fatal */ }
  }
  return docs;
}

function loadWorkspaceSkillDocs(resolved, useCache = true) {
  const wsRoots = [
    path.join(resolved, '.agents', 'skills'),
    path.join(resolved, '.agent', 'skills'),
    path.join(resolved, '.gemini', 'skills'),
    path.join(resolved, '.claude', 'skills'),
    path.join(resolved, '.codex', 'skills'),
  ];
  const existingRoots = wsRoots.filter((r) => fs.existsSync(r));
  if (!existingRoots.length) return [];

  const wsFastSig = computeFastSig(existingRoots);
  const wsCacheFile = path.join(WS_CACHE_DIR, `${crypto.createHash('sha1').update(resolved).digest('hex').slice(0, 12)}.json`);
  if (useCache) {
    try {
      const cached = JSON.parse(fs.readFileSync(wsCacheFile, 'utf8'));
      if (
        cached &&
        cached.version === CACHE_VERSION &&
        cached.schema === CACHE_SCHEMA &&
        cached.home === HOME_DIR &&
        cached.cwd === resolved &&
        cached.fastSig === wsFastSig &&
        typeof cached.builtAt === 'number' &&
        (Date.now() - cached.builtAt) < CACHE_TTL_MS &&
        Array.isArray(cached.docs)
      ) {
        return cached.docs.map(hydrateDoc);
      }
    } catch { /* cache miss */ }
  }

  const seenRealDirs = new Set();
  const wsByName = new Map();
  for (const wr of existingRoots) {
    collectSkillFilesFromRoot(wr, seenRealDirs, wsByName, {
      preferFrontmatterName: false,
      maxDepth: 4,
      autoBm25: true,
      collectAliases: true,
    });
  }
  if (!wsByName.size) return [];

  const wsDocs = [];
  const rawWsDocs = [];
  for (const [n, file, bodyBytes, preParsed, autoBm25, aliases] of resolveUniqueAliases(wsByName)) {
    try {
      const parsed = preParsed || frontmatter(head(file));
      const filePath = file.replace(/\\/g, '/');
      const nameToks = tokens(n.replace(/[-_]/g, ' '));
      const terms = [...nameToks, ...nameToks, ...nameToks, ...tokens(parsed.fm.description || '')];
      const tf = buildTf(terms);
      const docLen = terms.length;
      const explicitRes = [n, ...aliases].map(compileExplicitRe);
      wsDocs.push({ name: n, aliases, filePath, autoBm25, nameSet: new Set(nameToks), terms, tf, docLen, fmChars: parsed.fmChars, bodyBytes, fm: parsed.fm, explicitRes });
      const rawDoc = { name: n, filePath, autoBm25, nameToks, terms, tf, docLen, fmChars: parsed.fmChars, bodyBytes };
      if (aliases.length) rawDoc.aliases = aliases;
      rawWsDocs.push(rawDoc);
    } catch { /* ignore */ }
  }
  if (useCache) {
    try {
      fs.mkdirSync(WS_CACHE_DIR, { recursive: true });
      fs.writeFileSync(wsCacheFile, JSON.stringify({
        version: CACHE_VERSION,
        schema: CACHE_SCHEMA,
        home: HOME_DIR,
        cwd: resolved,
        fastSig: wsFastSig,
        builtAt: Date.now(),
        docs: rawWsDocs,
      }));
    } catch { /* non-fatal */ }
  }
  return wsDocs;
}

function buildIndex(dir = SKILLS, useCache = true, cwd = '', prebuiltGlobalDocs = null) {
  const globalDocs = prebuiltGlobalDocs || buildGlobalSkillDocs(dir, useCache);
  if (!cwd || typeof cwd !== 'string') return globalDocs;
  let resolved;
  try { resolved = path.resolve(cwd); } catch { return globalDocs; }
  if (resolved === HOME_DIR || !fs.existsSync(resolved)) return globalDocs;

  const wsDocs = loadWorkspaceSkillDocs(resolved, useCache);
  if (!wsDocs.length) return globalDocs;

  const wsClaimedAll = new Set();
  for (const d of wsDocs) {
    wsClaimedAll.add(normSkillName(d.name));
    for (const a of (d.aliases || [])) wsClaimedAll.add(normSkillName(a));
  }
  const merged = new Map();
  for (const d of wsDocs) {
    merged.set(normSkillName(d.name), d);
  }
  for (const d of globalDocs) {
    const key = normSkillName(d.name);
    if (wsClaimedAll.has(key) || merged.has(key)) continue;
    let docToAdd = d;
    if (d.aliases && d.aliases.some((a) => wsClaimedAll.has(normSkillName(a)))) {
      const filteredAliases = d.aliases.filter((a) => !wsClaimedAll.has(normSkillName(a)));
      docToAdd = {
        ...d,
        aliases: filteredAliases,
        explicitRes: [d.name, ...filteredAliases].map(compileExplicitRe),
      };
    }
    merged.set(key, docToAdd);
  }
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const INDEX_META_CACHE = new WeakMap();

function getIndexMeta(docs) {
  let meta = INDEX_META_CACHE.get(docs);
  if (!meta) {
    const docMap = new Map();
    const commands = new Map();
    const autoDocs = [];
    for (const d of docs) {
      docMap.set(d.name, d);
      for (const name of [d.name, ...(d.aliases || [])]) commands.set(name.toLowerCase(), d.name);
      if (d.autoBm25 !== false) autoDocs.push(d);
    }
    const bm25Meta = docs._bm25Meta || computeBm25Meta(autoDocs);
    meta = { docMap, commands, autoDocs, bm25Meta };
    INDEX_META_CACHE.set(docs, meta);
  }
  return meta;
}

function bm25(prompt, docs, precomputedMeta = null) {
  const q = [...new Set(tokens(prompt))];
  if (!q.length || !docs.length) return [];
  const meta = precomputedMeta || computeBm25Meta(docs);
  const { avg, idf, nameDf } = meta;
  const k1 = 1.2, b = 0.75;
  const scored = [];
  for (const d of docs) {
    let score = 0, hits = 0, strongSingle = false;
    const tfMap = d.tf || buildTf(d.terms);
    const docLen = d.docLen || d.terms.length;
    for (const t of q) {
      const tf = Object.hasOwn(tfMap, t) ? tfMap[t] : 0;
      if (!tf) continue;
      const idfVal = Object.hasOwn(idf, t) ? idf[t] : 0;
      const nDf = Object.hasOwn(nameDf, t) ? nameDf[t] : 0;
      const distinct = t.length > 2 && d.nameSet.has(t) && nDf <= 2;
      score += (distinct ? 2 : 1) * idfVal * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * docLen / avg));
      hits++;
      if (t.length >= 4 && d.nameSet.has(t) && nDf <= 2 && !GENERIC_NAME_WORDS.has(t)) {
        strongSingle = true;
      }
    }
    if (d.bodyBytes > 25000) score *= 0.8;
    const pass = (hits >= 2 && score >= 7.8) || (hits === 1 && strongSingle && score >= 8.0);
    if (pass) scored.push({ name: d.name, score });
  }
  return scored.sort((x, y) => y.score - x.score);
}

function escRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ACTION_NEGATION_RE = /\b(?:don'?t|do not|never|skip|avoid|no)\s+(?:(?:write|add|do|run|use|touch|change|modify|perform)\s+)?(?:refactoring?|refactor\s+plan|tests?|testing|docker|review(?:ing)?|migrations?|deployments?|animations?|diagrams?|commits?|prs?|pull requests?)\b(?:\s+(?:my|the|this|any|our)\s+\w+)?/gi;

function cleanPrompt(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]{35,}`/g, ' ')
    .replace(/^\s*at\s+[\w.$<>[\]()/\\:-]+(?::\d+)*(?:\s*\([^)]*\))?\s*$/gm, ' ')
    .replace(/^\s*File\s+"[^"]+",\s+line\s+\d+.*$/gm, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(ACTION_NEGATION_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PURE_QUESTION_START_RE = /^\s*(?:what(?:'s|\s+is|\s+are|\s+does)|explain(?:\s+what|\s+how|\s+why|\s+this)?|how\s+(?:does|do)\b.+\bwork\b|define\b|difference\s+between\b|compare\b)/i;
const TASK_VERB_RE = /\b(build|create|write|fix|implement|refactor|debug|diagnos\w*|optimiz\w*|add|setup|set up|configur\w*|design|audit|review|migrat\w*|deploy|profil\w*|test|prevent|secure|harden|make|convert|generat\w*|pack|scan|check|find which|upgrad\w*)\b/i;

function isPureQuestion(cleaned) {
  if (!cleaned || cleaned.length > 140) return false;
  return PURE_QUESTION_START_RE.test(cleaned) && !TASK_VERB_RE.test(cleaned);
}

function detectRepoBoosts(cwd) {
  const boosts = {};
  if (!cwd || typeof cwd !== 'string') return boosts;
  let resolved;
  try { resolved = path.resolve(cwd); } catch { return boosts; }
  if (resolved === HOME_DIR || !fs.existsSync(resolved)) return boosts;

  const has = (f) => fs.existsSync(path.join(resolved, f));
  const bump = (name, val) => { boosts[name] = Math.max(boosts[name] || 0, val); };

  if (has('go.mod')) bump('go-engineering', 2.0);
  if (has('Cargo.toml')) bump('rust-engineering', 2.0);
  if (has('pyproject.toml') || has('requirements.txt')) bump('python-engineering', 2.0);
  if (has('pnpm-workspace.yaml') || has('turbo.json') || has('nx.json')) bump('monorepo-build-tooling', 2.0);
  if (has('Dockerfile') || has('docker-compose.yml') || has('compose.yaml')) bump('devops-cicd', 1.5);
  if (has('main.tf') || has('terraform.tf') || has('.terraform.lock.hcl')) bump('terraform-cloud-iac', 2.0);

  const pkgPath = path.join(resolved, 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const raw = head(pkgPath);
      if (/"(?:react-native|expo)"\s*:/.test(raw)) {
        bump('mobile-engineering', 2.0);
        bump('animate-expo', 1.5);
      }
      if (/"(?:playwright|@playwright\/test|vitest|jest)"\s*:/.test(raw)) bump('testing-engineering', 1.5);
      if (/"(?:react|next)"\s*:/.test(raw)) bump('typescript-react-node', 1.5);
    } catch { /* ignore */ }
  }
  return boosts;
}

// T3 replays these as separate messages. Routing them can consume a session's
// first hint before the user actually asks for that skill.
const T3_HANDOFF = /^Context handoff \([^)\r\n]+\):\s*Provider context handoff\. Thread:/;
const T3_REPLAY = /^(?:\[Historical user; user_message; thread=|Delegated task node:delegated-task:\S+ (?:in child thread thread:delegated-task:\S+ )?(?:\([^\r\n]*\) )?\[(?:completed|failed|cancelled|canceled)\]:)/;

function unwrapT3Prompt(prompt) {
  let text = String(prompt || '').trimStart();
  if (!text) return '';
  // Strip T3 Code harness instruction/runtime wrappers so boilerplate never triggers skill hints.
  if (text.includes('<t3_code_instructions>') || text.includes('<user_request>')) {
    const reqRe = /<user_request>([\s\S]*?)<\/user_request>/g;
    let lastReq = null;
    let rm;
    while ((rm = reqRe.exec(text)) !== null) lastReq = rm[1];
    if (lastReq !== null) {
      text = lastReq.trim();
    } else {
      text = text
        .replace(/<t3_code_instructions>[\s\S]*?<\/t3_code_instructions>/g, '')
        .replace(/<runtime_info>[\s\S]*?<\/runtime_info>/g, '')
        .trim();
    }
  }
  const trimmed = text.trimStart();
  if (!trimmed || T3_REPLAY.test(trimmed)) return '';
  if (T3_HANDOFF.test(trimmed)) {
    const marker = /\r?\nUser message:\r?\n/g;
    let lastEnd = -1;
    let m;
    while ((m = marker.exec(trimmed)) !== null) lastEnd = m.index + m[0].length;
    return lastEnd >= 0 ? trimmed.slice(lastEnd).trim() : '';
  }
  return text;
}

function scorePrompt(prompt, docs, host = 'claude', cwd = '') {
  prompt = unwrapT3Prompt(prompt);
  if (!prompt) {
    return { cleaned: '', pureQuestion: false, boosts: {}, picked: [], candidates: [] };
  }
  const { docMap, commands, autoDocs, bm25Meta } = getIndexMeta(docs);
  // A standalone skill request needs no fuzzy matches or repository scan.
  const exact = prompt.trim().match(/^(?:use\s+)?[/$@](\S+)$/i);
  const name = exact && commands.get(exact[1].toLowerCase());
  if (name) {
    const candidate = { name, explicit: true, totalScore: 100, ruleScore: 0, ruleHits: 0,
      bm25Score: 0, repoBoost: 0, bodyBytes: docMap.get(name).bodyBytes, sources: ['explicit'], status: 'kept' };
    return { cleaned: prompt.trim(), pureQuestion: false, boosts: {}, picked: [name], candidates: [candidate] };
  }
  const command = prompt.trim().match(/^\/(\S*)/);
  if (command && !commands.has(command[1].toLowerCase())) {
    return { cleaned: '', pureQuestion: false, boosts: {}, picked: [], candidates: [] };
  }
  const boosts = detectRepoBoosts(cwd);

  const candidates = new Map();
  const ensure = (name) => {
    let c = candidates.get(name);
    if (!c) {
      const doc = docMap.get(name);
      c = { name, explicit: false, ruleScore: 0, ruleHits: 0, bm25Score: 0, repoBoost: 0, bodyBytes: doc ? doc.bodyBytes : 0, sources: [], status: '' };
      candidates.set(name, c);
    }
    return c;
  };

  const cleaned = cleanPrompt(prompt);
  if (!cleaned) {
    return { cleaned, pureQuestion: false, boosts, picked: [], candidates: [] };
  }

  const lowerCleaned = cleaned.toLowerCase();
  for (const d of docs) {
    const res = d.explicitRes || (d.explicitRes = [d.name, ...(d.aliases || [])].map(compileExplicitRe));
    if (res.some((re) => re.test(lowerCleaned))) {
      const c = ensure(d.name);
      c.explicit = true;
      c.sources.push('explicit');
    }
  }

  const hasExplicit = [...candidates.values()].some((c) => c.explicit);
  // An automatic skill hint would require a file read the user has ruled out.
  if (!hasExplicit && /(?:^|[.!?]\s+)(?:without (?:using )?(?:any )?tools?[, ]|(?:do not|don't) (?:use|call) (?:any )?tools?\b|no tools?[.!,:])/i.test(cleaned)) {
    return { cleaned, pureQuestion: false, boosts, picked: [], candidates: [] };
  }
  const pureQuestion = !hasExplicit && isPureQuestion(cleaned);
  if (pureQuestion) {
    return { cleaned, pureQuestion: true, boosts, picked: [], candidates: [] };
  }

  for (const [re, skills, weight] of WEIGHTED_RULES) {
    if (!re.test(cleaned)) continue;
    for (const s of skills) {
      if (!docMap.has(s)) continue;
      const c = ensure(s);
      if (c.ruleHits === 0) c.ruleScore = weight;
      else c.ruleScore = Math.min(c.ruleScore + 4, weight + 12);
      c.ruleHits++;
      c.sources.push(`rule(${weight})`);
    }
  }

  for (const hit of bm25(cleaned, autoDocs, bm25Meta)) {
    if (AUTO_INTENT[hit.name] && !AUTO_INTENT[hit.name].test(cleaned)) continue;
    const c = ensure(hit.name);
    c.bm25Score = Math.max(c.bm25Score, hit.score);
    c.sources.push(`bm25(${hit.score.toFixed(1)})`);
  }

  const ranked = [...candidates.values()].map((c) => {
    const promptScore = (c.explicit ? 100 : 0) + c.ruleScore + (c.ruleScore > 0 ? Math.min(c.bm25Score * 0.15, 2.5) : (c.bm25Score > 0 ? 7.0 + Math.min(c.bm25Score, 50) * 0.05 : 0));
    c.repoBoost = promptScore > 0 ? (boosts[c.name] || 0) : 0;
    c.totalScore = promptScore + c.repoBoost;
    return c;
  }).sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (a.explicit !== b.explicit) return a.explicit ? -1 : 1;
    if (a.bodyBytes !== b.bodyBytes) return a.bodyBytes - b.bodyBytes;
    return a.name.localeCompare(b.name);
  });

  const picked = [];
  const usedGroups = new Set();
  for (const c of ranked) {
    if (!c.explicit && picked.length >= MAX) { c.status = 'dropped(max)'; continue; }
    const grp = GROUP_OF.get(c.name);
    if (!c.explicit && grp !== undefined && usedGroups.has(grp)) {
      c.status = 'dropped(conflict-group)';
      continue;
    }
    if (!c.explicit && picked.length === 1) {
      const slot1 = candidates.get(picked[0]);
      const allowSecond = c.explicit || (c.totalScore >= 14 && (slot1.bodyBytes <= 12000 || c.totalScore >= 18));
      if (!allowSecond) {
        c.status = 'dropped(slot2-gate)';
        continue;
      }
    }
    c.status = 'kept';
    picked.push(c.name);
    if (grp !== undefined) usedGroups.add(grp);
  }

  return { cleaned, pureQuestion: false, boosts, picked, candidates: ranked };
}

function route(prompt, docs, host = 'claude', cwd = '') {
  return scorePrompt(prompt, docs, host, cwd).picked;
}

function pruneOldSessions() {
  try {
    const now = Date.now();
    try {
      const st = fs.statSync(PRUNE_MARKER);
      if (now - st.mtimeMs < PRUNE_INTERVAL_MS) return;
    } catch { /* first prune */ }
    fs.mkdirSync(SESSION_DIR, { recursive: true });
    fs.writeFileSync(PRUNE_MARKER, '');
    for (const f of fs.readdirSync(SESSION_DIR)) {
      const fp = path.join(SESSION_DIR, f);
      try {
        if (now - fs.statSync(fp).mtimeMs > SESSION_TTL_MS) fs.unlinkSync(fp);
      } catch { /* ignore */ }
    }
  } catch { /* non-fatal */ }
}

function seenFile(host, sessionId) {
  const safeHost = String(host || 'claude').replace(/[^\w-]/g, '_');
  const safeId = String(sessionId).replace(/[^\w-]/g, '_');
  return path.join(SESSION_DIR, `${safeHost}-${safeId}.json`);
}

function dedupeForSession(picked, host, sessionId, inputKey) {
  if (!sessionId || !picked.length) return picked;
  pruneOldSessions();
  const file = seenFile(host, sessionId);
  let seen = [];
  try { seen = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first hint */ }
  if (inputKey) seen = seen.inputKey === inputKey ? seen.skills : [];
  const fresh = picked.filter((n) => !seen.includes(n));
  if (fresh.length) {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const skills = seen.concat(fresh);
      fs.writeFileSync(file, JSON.stringify(inputKey ? { inputKey, skills } : skills));
    } catch (e) { process.stderr.write(`skill-router: ${e.message}\n`); }
  }
  return fresh;
}

function skillPath(name, docs) {
  const dir = SKILLS.replace(/\\/g, '/');
  if (docs) {
    const d = docs.find((x) => x.name === name);
    if (d && d.filePath) return d.filePath;
  }
  return `${dir}/${name}/SKILL.md`;
}

function hint(picked, docs, prompt = '') {
  // Keep structured results intact when a caller already supplied the exact path.
  const supplied = prompt.replace(/\\/g, '/');
  const home = HOME_DIR.replace(/\\/g, '/') + '/';
  const display = file => file.startsWith(home) ? '~/' + file.slice(home.length) : file;
  const absent = file => {
    const at = supplied.indexOf(file);
    if (at < 0) return true;
    return !/(?:^|[\s("'\x60])$/.test(supplied.slice(0, at)) ||
      !/^(?:$|[\s)"'\x60,;])/.test(supplied.slice(at + file.length));
  };
  const paths = picked.map(name => skillPath(name, docs))
    .filter(file => absent(file) && absent(display(file))).map(display);
  if (!paths.length) return '';
  if (paths.length > 1) {
    const root = path.posix.dirname(path.posix.dirname(paths[0])) + '/';
    if (paths.every(file => file.startsWith(root))) {
      return `If relevant under ${root}: ${paths.map(file => file.slice(root.length)).join(', ')}`;
    }
  }
  return `If relevant: ${paths.join(', ')}`;
}

function formatAntigravity(input, docs) {
  const prompt = typeof input.lastUserInput === 'string' ? input.lastUserInput : '';
  if (!prompt) return {};
  const cwd = input.cwd || (Array.isArray(input.workspacePaths) ? input.workspacePaths[0] : '') || '';
  const allDocs = cwd ? buildIndex(SKILLS, true, cwd, docs) : docs;
  const agent = input.agent || input.agent_type || input.subagent_type || input.role || '';
  const sessionKey = agent ? `antigravity:${agent}` : 'antigravity';
  let picked = route(prompt, allDocs, 'antigravity', cwd);
  // Suppress repeated model steps for the same input, not future requests in this conversation.
  const inputKey = crypto.createHash('sha256').update(JSON.stringify([cwd, prompt])).digest('hex');
  picked = dedupeForSession(picked, sessionKey, input.conversationId || input.session_id, inputKey);
  if (!picked.length) return {};
  const message = hint(picked, allDocs, prompt);
  return message ? { injectSteps: [{ systemMessage: { systemMessage: message } }] } : {};
}

function audit(dir = SKILLS) {
  const errors = [];
  const warnings = [];
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
  catch (e) { console.error(`skill-router audit: cannot read ${dir}: ${e.message}`); process.exit(1); }
  const names = new Set();
  for (const e of entries) {
    if (e.isFile() && e.name === 'INDEX.md') continue;
    if (!e.isDirectory()) { errors.push(`Non-directory item in skills dir: ${e.name}`); continue; }
    const file = path.join(dir, e.name, 'SKILL.md');
    if (!fs.existsSync(file)) { errors.push(`Missing SKILL.md in ${e.name}`); continue; }
    const { fm, fmChars } = frontmatter(head(file));
    if (!fm.name || !fm.description) {
      errors.push(`Invalid frontmatter (requires name + description) in ${e.name}`);
      continue;
    }
    if (fmChars > 500) warnings.push(`Large frontmatter (${fmChars} chars): ${e.name}`);
    names.add(e.name);
  }
  const totalDocs = buildIndex(dir, false);
  const indexedNames = new Set(names);
  for (const d of totalDocs) {
    indexedNames.add(d.name);
    indexedNames.add(normSkillName(d.name));
    for (const a of (d.aliases || [])) {
      indexedNames.add(a);
      indexedNames.add(normSkillName(a));
    }
  }
  for (const [, skills] of WEIGHTED_RULES) {
    for (const s of skills) {
      if (!indexedNames.has(s) && !indexedNames.has(normSkillName(s))) {
        if (OPTIONAL_RULE_SKILLS.has(s)) warnings.push(`Optional rule skill not installed: ${s}`);
        else errors.push(`Rule references missing skill: ${s}`);
      }
    }
  }
  console.log(`skill-router audit: ${names.size} library skills (${totalDocs.length} total across all providers), ${errors.length} errors, ${warnings.length} warnings`);
  if (warnings.length) console.log(`Warnings: ${warnings.length} (e.g. ${warnings.slice(0, 5).join('; ')})`);
  if (errors.length) {
    for (const err of errors) console.error('ERROR:', err);
    process.exit(1);
  }
}

function bench(docs) {
  const sample = [
    'fix typo in README',
    'optimize slow postgres query with explain analyze and composite index',
    'our server crashes under traffic spikes when downstream stripe times out',
    'make a minimalist editorial ui bento grid',
    'users can read other tenants invoices by changing the id in the url',
    'add request ids to our json logs so we can trace failures across services',
    'design a rest api with idempotency and pagination',
    'what is kubernetes',
    'write playwright e2e test and integration test suite',
    'update the readme with install steps',
  ];
  // Warm index
  route(sample[0], docs, 'claude');
  const times = [];
  const tStart = performance.now();
  for (let i = 0; i < 100; i++) {
    const t0 = performance.now();
    route(sample[i % sample.length], docs, 'claude');
    times.push(performance.now() - t0);
  }
  const totalMs = performance.now() - tStart;
  times.sort((a, b) => a - b);
  const p95 = times[Math.floor(times.length * 0.95)];
  console.log(`skill-router bench: 100 warm routes in ${totalMs.toFixed(1)}ms (avg ${(totalMs / 100).toFixed(2)}ms, p95 ${p95.toFixed(2)}ms)`);
}

function test() {
  const assert = require('assert');
  const docs = buildIndex(SKILLS, false);
  assert.ok(docs.length >= 200, `expected >=200 skills, got ${docs.length}`);
  const names = new Set(docs.map((d) => d.name));
  for (const [, skills] of WEIGHTED_RULES) {
    for (const s of skills) {
      if (!names.has(s) && !OPTIONAL_RULE_SKILLS.has(s)) {
        assert.ok(names.has(s), `rule names missing skill: ${s}`);
      }
    }
  }
  for (const d of docs) assert.ok(d.terms.length >= 3, `no description parsed: ${d.name}`);

  assert.deepStrictEqual(
    frontmatter('---\nname: x\ndescription: >\n  folded one\n  two\nother: y\n---\n').fm,
    { name: 'x', description: 'folded one two', other: 'y' }
  );
  assert.strictEqual(stem('debugging'), 'debug');
  assert.strictEqual(stem('caching'), 'cache');
  assert.strictEqual(stem('indexes'), 'index');
  assert.strictEqual(stem('migrations'), 'migration');

  const r = (p, h = 'claude', cwd = '') => route(p, docs, h, cwd);
  const has = (p, s, h = 'claude') => assert.ok(r(p, h).includes(s), `${JSON.stringify(p)} -> ${r(p, h)} (want ${s})`);
  const none = (p, h = 'claude') => assert.deepStrictEqual(r(p, h), [], `${JSON.stringify(p)} should route nothing`);

  // Trivial & everyday prompts stay 100% silent
  for (const p of [
    'fix typo in README', 'rename this variable', 'what does qa mean', 'the build is quick',
    'thanks, looks good', 'yes do it', 'continue', 'update the readme with install steps',
    'write a function to parse dates', 'fix the failing test in auth', 'add logging to the api handler',
    'explain this error message', 'install dependencies and run the build', 'why is this slow',
    'move this helper into utils', 'check git status', 'fix typo in database comment',
    'fix this typescript error',
  ]) none(p);
  has('/caveman build the frontend', 'caveman');
  none('/unknown-command build the frontend');

  // 27 stress-test edge cases (negations, code/stack-trace/URL stripping, conceptual questions, symptoms)
  none('do not write tests yet, just fix the typo');
  none('skip docker for now, rename the variable');
  none('no refactoring please, just change the port number');
  none('dont review my code, just tell me what port it runs on');
  none('fix this typo in the title\n```\nimport { postgres } from "pg";\n// docker stripe oauth2 kubernetes graphql\nconst redis = createClient();\n```');
  none('what does this error mean?\nError: ECONNRESET at postgres.connect\n  at node_modules/playwright/index.js:42\n  at graphql.ts:10');
  none('what is kubernetes');
  none('what is an adr');
  none('how does oauth2 work conceptually');
  none('explain what a circuit breaker is');

  has('my express endpoints return inconsistent error shapes and lack cursor paging', 'api-design');
  has('users can read other tenants invoices by changing the id in the url', 'appsec-auth');
  has('this query takes 4 seconds on 2 million rows', 'database-engineering');
  has('the container image is 1.4gb and runs as root', 'devops-cicd');
  assert.deepStrictEqual(r('our server crashes under traffic spikes when downstream stripe times out'), ['resilience-patterns']);
  has('react component keeps refetching in an infinite loop inside useEffect', 'typescript-react-node');
  has('button has no focus ring and screen readers skip the modal', 'accessibility-a11y');
  has('find which commit broke checkout last week', 'git-release-workflow');
  has('make our llm call always return valid json and test it against 20 cases', 'ai-llm-engineering');
  has('browsers block our fetch request with preflight header error', 'networking-protocols');
  has('our app freezes when scrolling 500 items on android', 'mobile-engineering');
  has('pnpm install creates duplicate react versions across packages', 'monorepo-build-tooling');
  has('add request ids to our json logs so we can trace failures across services', 'observability-incidents');
  has('page jumps around when images load and lighthouse score is 48', 'performance-engineering');
  has('tests randomly fail in ci because they share a global db row and use setTimeout', 'testing-engineering');
  has('design how our order service publishes events reliably without dual writes', 'system-design');
  assert.deepStrictEqual(r('make a minimalist editorial ui bento grid'), ['minimalist-ui']);

  // All 20 SWE domain skills + core existing skills
  has('design a rest api with idempotency and pagination', 'api-design');
  has('optimize slow postgres query with explain analyze and composite index', 'database-engineering');
  has('design a distributed system with outbox pattern and redis cache invalidation', 'system-design');
  has('write playwright e2e test and integration test suite with deterministic mocks', 'testing-engineering');
  has('create multi-stage dockerfile and github actions ci/cd workflow', 'devops-cicd');
  has('profile cpu flamegraph and optimize core web vitals lcp and bundle size', 'performance-engineering');
  has('add opentelemetry distributed tracing and structured logging with slo alerts', 'observability-incidents');
  has('implement oauth2 pkce authentication and prevent idor and ssrf', 'appsec-auth');
  has('add circuit breaker, exponential backoff with jitter, and graceful shutdown', 'resilience-patterns');
  has('fix typescript strict discriminated union and react server component state', 'typescript-react-node');
  has('debug asyncio event loop blocking in fastapi with pydantic validation', 'python-engineering');
  has('fix goroutine leak using errgroup and run go test -race', 'go-engineering');
  has('fix tokio Send bound and replace unwrap with thiserror in rust', 'rust-engineering');
  has('audit wcag accessibility keyboard navigation and modal focus trap', 'accessibility-a11y');
  has('use git bisect to find regression and set up semver changelog', 'git-release-workflow');
  has('build hybrid rag pipeline with structured output and prompt injection defense', 'ai-llm-engineering');
  has('write an adr architecture decision record and operational runbook', 'technical-docs');
  has('fix circular dependency in pnpm workspace and turborepo cache', 'monorepo-build-tooling');
  has('optimize react native flashlist and expo deep link offline sync', 'mobile-engineering');
  has('debug cors preflight and nginx 504 gateway timeout on sse stream', 'networking-protocols');

  has('debug why login is flaky', 'diagnosing-bugs');
  has('use the tdd skill here', 'tdd');
  has('apply safe-refactor to utils', 'safe-refactor');
  has('use Notebook LLM to digest these youtube videos', 'notebooklm');
  has('fix this jupyter notebook cell', 'jupyter-notebooks');
  has('compress my CLAUDE.md to save tokens', 'caveman-compress');
  assert.deepStrictEqual(r('the api returns 500 sometimes, find out why'), ['diagnosing-bugs']);
  has('full send this change', 'full-send');
  has('full stop when the PR is ready', 'full-stop');
  has('monitor this pull request', 'babysit-pr');
  has('take over this branch', 'takeover');
  has('catch me up', 'catch-up');
  has('teach me this subsystem', 'teach');
  has('council this change', 'council');
  has('open a PR for this branch', 'file-pr');
  has('return complete code without placeholders', 'full-output-enforcement');
  has('assess data quality in this CSV dataset', 'analyze-data-quality');
  has('validate the methodology and calculations in this analysis', 'validate-data');
  has('create a semantic layer for analytics metrics', 'create-data-context');
  has('use sol-loop to review this change', 'sol-loop');
  has('apply gpt-taste to this website', 'gpt-taste');
  has('use caveman-optimize for this observation', 'caveman-optimize');
  has('scan this repo for leaked secrets and vulnerable dependencies with strix', 'ci-security-scanning-with-strix');
  has('make a pitch deck brand kit with logo and colors', 'brandkit');
  has('estimate the TAM SAM SOM market size for our product', 'market-sizing');
  has('pack this codebase into one file for an llm', 'repomix');
  has('add a dashboard showing weekly revenue', 'build-dashboard');
  has('write a spec for the login feature', 'to-spec');

  for (const prompt of [
    'Optimize Codex terminal token context usage visibility and T3 Code performance',
    'Use GPT 6.1 Sol Low for daily disk cleanup',
    'Give precise accurate output without descriptive filler',
  ]) {
    assert.ok(!r(prompt).some((name) => Object.hasOwn(AUTO_INTENT, name)), `${prompt} -> ${r(prompt)}`);
  }

  // Conflict-group deduplication
  assert.deepStrictEqual(r('redesign frontend ui for settings page'), ['impeccable']);
  assert.ok(r('redesign frontend ui using apple-design').includes('apple-design'));

  // Word boundaries on explicit mentions
  assert.ok(!r('check https://example.com/my-api-design-notes/v2').includes('api-design'));
  has('apply api-design here', 'api-design');

  // Cross-provider & cross-agent routing: every skill is assignable on any host/agent
  for (const h of ['claude', 'codex', 'opencode', 'antigravity', 't3-delegate']) {
    has('use imagegen skill for a hero image', 'imagegen', h);
    has('use caveman skill', 'caveman', h);
    has('apply poteto-mode here', 'poteto-mode', h);
    has('use tdd here', 'tdd', h);
  }
  has('use report-to-pdf for this output', 'report-to-pdf', 'antigravity');
  if (names.has('brainstorming')) has('use brainstorming skill for this feature', 'brainstorming', 'codex');
  if (names.has('docx')) has('use docx for this document', 'docx', 'claude');
  if (names.has('egm-review')) has('apply egm-review to this plan', 'egm-review', 'opencode');

  // Workspace context tie-breaker: boosts matching repo skills when prompt already scores, never from 0
  const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'router-repo-test-'));
  try {
    fs.writeFileSync(path.join(tmpRepo, 'go.mod'), 'module example.com/app\n');
    assert.deepStrictEqual(r('fix typo in README', 'claude', tmpRepo), []);
    const boosted = scorePrompt('fix goroutine leak using errgroup', docs, 'claude', tmpRepo);
    assert.ok(boosted.candidates.find((c) => c.name === 'go-engineering').repoBoost === 2.0);
  } finally {
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  }

  // Slot-2 confidence/size gate: a 10-point secondary rule does NOT take slot #2
  assert.deepStrictEqual(r('downstream stripe times out under traffic spikes'), ['resilience-patterns']);

  // Exact-path hint check (no <name> placeholder)
  const local = [{name: 'example', filePath: HOME_DIR.replaceAll('\\', '/') + '/.agents/skills/example/SKILL.md'}];
  const short = '~/.agents/skills/example/SKILL.md';
  assert.ok(hint(['example'], local).includes(short));
  assert.strictEqual(hint(['example'], local, 'Use ' + short), '');
  assert.strictEqual(hint(['example'], local, local[0].filePath), '');
  assert.ok(hint(['example'], local, short + '.backup'));
  const sampleHint = hint(['database-engineering'], docs);
  assert.ok(sampleHint.includes('database-engineering/SKILL.md') && !sampleHint.includes('<name>'));

  // Antigravity PreInvocation contract
  const agy0 = formatAntigravity({ invocationNum: 0, lastUserInput: 'optimize slow postgres query with explain analyze' }, docs);
  assert.ok(Array.isArray(agy0.injectSteps) && agy0.injectSteps[0].systemMessage.systemMessage.includes('database-engineering/SKILL.md'));
  assert.ok(formatAntigravity({ invocationNum: 1, lastUserInput: '/ast-grep' }, docs).injectSteps);
  assert.deepStrictEqual(formatAntigravity({ invocationNum: 0, lastUserInput: 'what is kubernetes' }, docs), {});

  // Explicit-mention false-positive guards for generic single-word skill names
  for (const p of [
    'use the index to speed up the lookup',
    'apply the fix to main.ts',
    'run research on competitor pricing',
    'use the docs for reference',
    'apply the theme to the navbar',
    'enable the plugin in config',
    'use the report from yesterday',
  ]) none(p);
  assert.ok(!r('with coverage enabled in jest').includes('coverage'), 'generic "with coverage" should not force-load coverage skill');

  // Explicit-mention positive forms for generic & distinctive single-word skills + MAX bypass
  has('use /index', 'index');
  has('use $research', 'research');
  has('use @index for this', 'index');
  has('use the qa skill for this', 'qa');
  has('use caveman for this reply', 'caveman');
  assert.deepStrictEqual(
    r('use /caveman, apply api-design, and apply safe-refactor').sort(),
    ['api-design', 'caveman', 'safe-refactor']
  );

  // Workspace skill override + near-identical name dedup (underscore vs hyphen)
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), 'router-ws-test-'));
  try {
    const customDir = path.join(tmpWs, '.agents', 'skills', 'custom-ws-skill');
    const dupDir = path.join(tmpWs, '.agents', 'skills', 'api_design');
    fs.mkdirSync(customDir, { recursive: true });
    fs.mkdirSync(dupDir, { recursive: true });
    fs.writeFileSync(path.join(customDir, 'SKILL.md'), '---\nname: custom-ws-skill\ndescription: Custom workspace-only workflow for widget frobnication\n---\nBody\n');
    fs.writeFileSync(path.join(dupDir, 'SKILL.md'), '---\nname: api_design\ndescription: Workspace override for API design\n---\nBody\n');
    const wsDocs = buildIndex(SKILLS, false, tmpWs, docs);
    assert.ok(wsDocs.some((d) => d.name === 'custom-ws-skill'), 'workspace skill should be indexed');
    const apiMatches = wsDocs.filter((d) => normSkillName(d.name) === 'api-design');
    assert.strictEqual(apiMatches.length, 1, 'near-identical api_design / api-design should dedupe to 1');
    assert.strictEqual(apiMatches[0].name, 'api_design', 'workspace skill should override global');
    assert.ok(route('apply custom-ws-skill here', wsDocs, 'claude', tmpWs).includes('custom-ws-skill'));
  } finally {
    fs.rmSync(tmpWs, { recursive: true, force: true });
  }

  // Per-agent session deduplication isolation
  const testSess = `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    assert.deepStrictEqual(dedupeForSession(['api-design'], 'claude:builder', testSess), ['api-design']);
    assert.deepStrictEqual(dedupeForSession(['api-design'], 'claude:builder', testSess), []);
    assert.deepStrictEqual(dedupeForSession(['api-design'], 'claude:reviewer', testSess), ['api-design']);
  } finally {
    for (const h of ['claude:builder', 'claude:reviewer']) {
      try { fs.unlinkSync(seenFile(h, testSess)); } catch { /* ignore */ }
    }
  }

  // MAX cap when two strong non-conflicting rules match
  assert.strictEqual(r('stripe frontend with animation and refactor and debug').length, MAX);

  // Library skill routing when installed in the current home
  if (names.has('ast-grep')) {
    has('use ast-grep here', 'ast-grep');
    has('use /ast-grep', 'ast-grep');
    has('find every call using ast-grep structural search', 'ast-grep');
  }
  if (names.has('code-review-graph')) {
    has('use code-review-graph here', 'code-review-graph');
    has('query callers_of and importers_of with code-review-graph', 'code-review-graph');
  }
  if (names.has('fastmcp')) {
    has('use fastmcp here', 'fastmcp');
    has('build a python mcp server with @mcp.tool', 'fastmcp');
  }
  if (names.has('debug')) {
    has('use /gsd-debug', 'debug');
    has('use $gsd-debug', 'debug');
    has('use gsd-debug', 'debug');
    has('use /debug', 'debug');
    has('use $debug', 'debug');
    has('use debug skill', 'debug');
    assert.ok(!r('use debug logging to print the variable').includes('debug'));
  }
  if (names.has('windows-powershell-engineering')) {
    has('write a powershell script with pester tests and check $LASTEXITCODE', 'windows-powershell-engineering');
  }
  if (names.has('mcp-server-engineering')) {
    has('build an mcp server with stdio and streamable http transport', 'mcp-server-engineering');
  }
  if (names.has('terraform-cloud-iac')) {
    assert.deepStrictEqual(r('configure terraform cloud remote state locking and aws vpc module'), ['terraform-cloud-iac']);
  }
  if (names.has('agent-evals-harness')) {
    has('build an agent evals harness with golden dataset and llm-as-judge', 'agent-evals-harness');
  }
  if (names.has('git-worktrees-stacked-prs')) {
    has('set up git worktrees and stacked prs with rebase --update-refs', 'git-worktrees-stacked-prs');
  }

  console.log(`skill-router: ok (${docs.length} skills indexed)`);
}

function parseArgs(argv) {
  const opts = { host: 'claude', agent: '', json: false, antigravity: false, test: false, audit: false, explain: false, bench: false, session: '', cwd: '', query: '' };
  const queryParts = [];
  let inQuery = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--test') { opts.test = true; inQuery = false; }
    else if (a === '--audit') { opts.audit = true; inQuery = false; }
    else if (a === '--bench') { opts.bench = true; inQuery = false; }
    else if (a === '--json') { opts.json = true; inQuery = false; }
    else if (a === '--antigravity') { opts.antigravity = true; opts.host = 'antigravity'; inQuery = false; }
    else if (a === '--claude') { opts.host = 'claude'; inQuery = false; }
    else if (a === '--codex') { opts.host = 'codex'; inQuery = false; }
    else if (a === '--opencode') { opts.host = 'opencode'; inQuery = false; }
    else if (a === '--host' && i + 1 < argv.length) { opts.host = argv[++i]; inQuery = false; }
    else if ((a === '--agent' || a === '--subagent') && i + 1 < argv.length) { opts.agent = argv[++i]; inQuery = false; }
    else if (a === '--session' && i + 1 < argv.length) { opts.session = argv[++i]; inQuery = false; }
    else if (a === '--cwd' && i + 1 < argv.length) { opts.cwd = argv[++i]; inQuery = false; }
    else if (a === '--explain') { opts.explain = true; inQuery = true; }
    else if (a === '--query') { inQuery = true; }
    else if (inQuery) { queryParts.push(a); }
  }
  opts.query = queryParts.join(' ');
  return opts;
}

function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, 'utf8');
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.test) { test(); return; }
  if (opts.audit) { audit(); return; }

  let prompt = opts.query;
  let sessionId = opts.session;
  let cwd = opts.cwd;
  let agent = opts.agent;
  let stdinInput = null;
  if (!prompt && !opts.bench) {
    stdinInput = readStdinJson();
    const ti = stdinInput && typeof stdinInput.tool_input === 'object' ? stdinInput.tool_input : null;
    prompt = typeof stdinInput.prompt === 'string'
      ? stdinInput.prompt
      : (typeof stdinInput.lastUserInput === 'string'
        ? stdinInput.lastUserInput
        : (ti && (ti.prompt || ti.task || ti.brief || ti.description) || ''));
    sessionId ||= stdinInput.session_id || stdinInput.conversationId || '';
    cwd ||= stdinInput.cwd || (Array.isArray(stdinInput.workspacePaths) ? stdinInput.workspacePaths[0] : '') || '';
    agent ||= stdinInput.agent || stdinInput.agent_type || stdinInput.subagent_type || stdinInput.role || '';
  }

  const docs = buildIndex(SKILLS, true, opts.antigravity ? '' : cwd);
  if (opts.bench) { bench(docs); return; }

  if (opts.antigravity) {
    const input = stdinInput || readStdinJson();
    if (Array.isArray(input)) {
      process.stdout.write(JSON.stringify(input.map((item) => formatAntigravity(item, docs))));
      return;
    }
    process.stdout.write(JSON.stringify(formatAntigravity(input, docs)));
    return;
  }

  if (opts.explain) {
    const res = scorePrompt(prompt, docs, opts.host, cwd);
    console.log(`cleaned: ${JSON.stringify(res.cleaned)}`);
    console.log(`pureQuestion: ${res.pureQuestion}`);
    console.log(`repoBoosts: ${JSON.stringify(res.boosts)}`);
    console.log(`picked: ${JSON.stringify(res.picked)}`);
    for (const c of res.candidates.slice(0, 8)) {
      console.log(`  ${c.name.padEnd(36)} score=${c.totalScore.toFixed(1).padEnd(5)} rule=${c.ruleScore} bm25=${c.bm25Score.toFixed(1)} repo=${c.repoBoost} size=${(c.bodyBytes / 1024).toFixed(1)}KB [${c.status}] ${c.sources.join(' ')}`);
    }
    return;
  }

  if (!prompt) {
    if (opts.json) process.stdout.write(JSON.stringify({ skills: [], paths: [], hint: '' }));
    return;
  }

  // A workspace override may have the same name but different instructions.
  const scope = cwd ? crypto.createHash('sha256').update(path.resolve(cwd)).digest('hex').slice(0, 16) : '';
  const sessionHost = [opts.host, agent, scope].filter(Boolean).join(':');
  const res = scorePrompt(prompt, docs, opts.host, cwd);
  const picked = dedupeForSession(res.picked, sessionHost, sessionId);

  if (opts.json) {
    const paths = picked.map((n) => skillPath(n, docs));
    process.stdout.write(JSON.stringify({ host: opts.host, agent: agent || undefined, skills: picked, paths, hint: hint(picked, docs, prompt) }));
    return;
  }

  if (opts.query) {
    const byName = new Map(res.candidates.map((c) => [c.name, c]));
    for (const n of picked) {
      const c = byName.get(n);
      console.log(`${n}\t${c ? c.totalScore.toFixed(1) : '0'}\t${skillPath(n, docs)}`);
    }
    return;
  }

  if (picked.length) process.stdout.write(hint(picked, docs, prompt));
}

main();
