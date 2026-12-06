// Single source of truth for profile content.
// Every claim here maps to the resume (Dec 2026), GitHub, or a merged PR.
// Edit this file to update the site; components read from it.

export const profile = {
  name: 'Ayush Kumar Singh',
  shortName: 'Ayush',
  role: 'AI & software engineer',
  location: 'Bengaluru, India',
  timezone: 'Asia/Kolkata',
  email: 'ayushks1602@gmail.com',
  // phone, reversed then base64: not readable in the page source or the repo (scrapers);
  // the footer decodes it only when a visitor taps 'Show number'
  phoneEnc: 'NTQ5MTg3Nzk3ODE5Kw==',
  url: 'https://www.ayushk5ingh.tech',
  resume: 'https://drive.google.com/file/d/1_DXBJJjtbSq97SvSdv6LX98GWWdWXGIX/view?usp=drive_link',
  description:
    'Ayush Kumar Singh is an AI and full-stack software engineer who ships LLM-powered products end to end. SDE at GoComet, previously ML at Nestlé India.',
  socials: [
    { label: 'GitHub', handle: 'AyushK5ingh', href: 'https://github.com/AyushK5ingh' },
    { label: 'LinkedIn', handle: 'ayushk5ingh', href: 'https://linkedin.com/in/ayushk5ingh' },
    { label: 'LeetCode', handle: 'AyushK5ingh', href: 'https://leetcode.com/u/AyushK5ingh/' },
    { label: 'X', handle: '@AyushK5ingh', href: 'https://x.com/AyushK5ingh' },
  ],
};

// Running strip under the hero. Every figure comes from the resume or GitHub.
export const ticker: { value: string; label: string }[] = [
  { value: '205+', label: 'commits shipped at GoComet' },
  { value: '40k+', label: 'lines of production code' },
  { value: '6+', label: 'LLMs orchestrated in one product' },
  { value: '0', label: 'labels needed by my ML detector' },
  { value: '99.6%', label: 'recall on enterprise data' },
  { value: '14', label: 'open-source PRs merged' },
  { value: '300+', label: 'DSA problems in C++' },
  { value: 'GSoC', label: 'pre-selected' },
];

export const now = {
  updated: 'Dec 2026',
  items: [
    'Building LLM tooling and agent workflows for GoComet’s AI logistics platform.',
    'Shipping AI side projects end to end: agents, sandboxes, multi-model routing.',
    'Contributing to open source: OpenCost (CNCF), freeCodeCamp, Layer5 and Meshery so far.',
  ],
};

export type Metric = { value: string; label: string };
export type Role = {
  company: string;
  title: string;
  team: string;
  place: string;
  start: string;
  end: string;
  summary: string;
  points: string[];
  metrics: Metric[];
  stack: string[];
  link?: { label: string; href: string };
};

export const experience: Role[] = [
  {
    company: 'GoComet',
    title: 'Software Development Engineer Intern',
    team: 'Engineering · AI logistics platform',
    place: 'Bengaluru',
    start: 'Aug 2026',
    end: 'Present',
    summary:
      'I build the AI tooling that makes a whole engineering team faster: an LLM that reviews every pull request, Claude Code automation that writes and ships work, and the full-stack platform underneath.',
    points: [
      'Built an LLM-powered PR review bot in Node.js on the Anthropic API. It reviews every pull request against a shared engineering rulebook, with cost guardrails on token spend so it scales to every PR.',
      'Wrote a Claude Code skill that automates the regression-to-PR workflow: it reads the regression sheet, writes the automation and prepares a review-ready pull request.',
      'Shipped full-stack features on QA Run Board (Next.js, TypeScript, PostgreSQL): ingestion pipelines from Jenkins and GitHub Actions, Google OAuth access control, analytics across 2,150+ nightly runs.',
      'Designed an API-driven Playwright framework for two product lines (Track AWB, Teleport Guarantee) that caught 4 product bugs before release.',
    ],
    metrics: [
      { value: '205+', label: 'commits shipped' },
      { value: '40k+', label: 'lines of code' },
      { value: '2,150+', label: 'nightly runs analysed' },
      { value: '4', label: 'bugs caught pre-release' },
    ],
    stack: ['Anthropic API', 'Claude Code', 'Node.js', 'TypeScript', 'Next.js', 'PostgreSQL', 'GitHub Actions', 'Jenkins', 'Playwright'],
  },
  {
    company: 'Nestlé India',
    title: 'Full Stack ML Intern',
    team: 'Data Quality & Governance',
    place: 'Gurugram',
    start: 'Apr 2025',
    end: 'Jul 2025',
    summary:
      'I shipped an ML system that finds bad data in enterprise datasets without a single labeled example, and the dashboard people use to act on it.',
    points: [
      'Architected a hybrid detector: deterministic rules for known error types plus an Isolation Forest for the unknown ones. Validated with confusion matrices across 3 datasets: 99.5% accuracy on training data, 99.3% on unseen data.',
      'Built a column-type inference step (numerical, categorical, datetime) that picks the right SQL/NoSQL validation rules per column, bringing misclassification down to 0.50%.',
      'Designed the React dashboard governance stakeholders use to explore flagged inconsistencies across 344,000+ records.',
    ],
    metrics: [
      { value: '93.8%', label: 'F1 score' },
      { value: '99.6%', label: 'recall' },
      { value: '344k+', label: 'records analysed' },
      { value: '0.50%', label: 'type misclassification' },
    ],
    stack: ['Python', 'pandas', 'scikit-learn', 'openpyxl', 'SQL', 'React'],
    link: { label: 'Case study', href: '/work/anomaly-detection' },
  },
];

export type Project = {
  slug?: string; // has a case study when set
  preview?: string; // file in src/assets/work, shown on hover
  name: string;
  year: string;
  line: string;
  stack: string[];
  repo?: string;
  demo?: string;
};

export const featured: Project[] = [
  {
    slug: 'vero',
    preview: 'vero.png',
    name: 'Vero',
    year: '2026',
    line: 'AI app builder: chat in, running app out. Agent workflows, cloud sandboxes, live preview.',
    stack: ['Next.js 15', 'React 19', 'tRPC', 'PostgreSQL', 'E2B', 'Inngest'],
    repo: 'https://github.com/AyushK5ingh/vero',
    demo: 'https://veroo-ai.vercel.app/',
  },
  {
    slug: 'echowealth',
    preview: 'echowealth.png',
    name: 'EchoWealth',
    year: '2025',
    line: 'Finance assistant that routes across 6+ LLMs (GPT-4o, DeepSeek-V3, Llama 3.3) over your real data.',
    stack: ['Node.js', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker'],
    repo: 'https://github.com/AyushK5ingh/EchoWealth',
    demo: 'https://ai-finance-rust.vercel.app/',
  },
  {
    slug: 'anomaly-detection',
    name: 'Anomaly detection',
    year: '2025',
    line: 'Unsupervised ML that finds bad data with zero labels. 99.6% recall. Built at Nestlé.',
    stack: ['Python', 'pandas', 'scikit-learn'],
    // Repo link intentionally omitted: the public repo contains NDA/data files. Re-add once cleaned.
  },
];

export const otherProjects: Project[] = [
  {
    name: 'Golang Contest Portal',
    year: '2026',
    line: 'Coding-contest platform in Go with auth, RBAC, contest management and automated test-case judging.',
    stack: ['Go', 'Docker', 'CI/CD'],
    repo: 'https://github.com/AyushK5ingh/golang-contest-portal',
  },
  {
    name: 'Scalable chat backend',
    year: '2025',
    line: 'Real-time messaging in Go. Redis pub/sub fans messages out across multiple server instances.',
    stack: ['Go', 'Gin', 'Redis', 'WebSockets'],
    repo: 'https://github.com/AyushK5ingh/scalable-chatapp-backend',
  },
  {
    name: 'Synthex',
    preview: 'synthex.png',
    year: '2026',
    line: 'Browser code editor: 10+ languages, snippets, code execution with run logs, collaboration.',
    stack: ['TypeScript', 'Turborepo', 'Tailwind'],
    repo: 'https://github.com/AyushK5ingh/Synthex',
    demo: 'https://synthex-black.vercel.app/',
  },
  {
    name: 'WatchTheDrop',
    preview: 'watchthedrop.png',
    year: '2026',
    line: 'Amazon price tracker that records price history and flags drops.',
    stack: ['Next.js', 'MongoDB', 'Cheerio'],
    repo: 'https://github.com/AyushK5ingh/Watch_the_Drop',
    demo: 'https://watch-the-drop-v2.vercel.app/',
  },
  {
    name: 'Call Break score tracker',
    year: '2026',
    line: 'Score keeper for the card game, synced live over Firebase so the whole table sees it.',
    stack: ['React 19', 'Tailwind v4', 'Firebase'],
    repo: 'https://github.com/AyushK5ingh/callbreak-score-tracker',
    demo: 'https://callbreak-lovat.vercel.app/',
  },
];

export type PR = { repo: string; number: number; title: string; date: string; href: string; note?: string };

const fcc = (number: number, title: string, date: string, note?: string): PR => ({
  repo: 'freeCodeCamp',
  number,
  title,
  date,
  note,
  href: `https://github.com/freeCodeCamp/freeCodeCamp/pull/${number}`,
});

// Verified merged via GitHub API on 2026-12-05.
const oc = (number: number, title: string, date: string, note?: string, repo = 'opencost'): PR => ({
  repo: repo === 'opencost' ? 'OpenCost' : `OpenCost/${repo.replace('opencost-', '').replace('-chart', '')}`,
  number,
  title,
  date,
  note,
  href: `https://github.com/opencost/${repo}/pull/${number}`,
});

export const pullRequests: PR[] = [
  oc(4264, 'fix(allocation): report an idle GPU as 0% efficient', '2026-12-04', 'A container charged for a GPU it never used was reported as 100% efficient. Restored the zero-usage check so GPU efficiency follows the same rules as CPU and RAM.'),
  oc(4257, 'fix(collector): cap the default restore workers at 16', '2026-12-03', 'Follow-up: without a CPU limit the default could reach 96 workers on a big node and bring the startup out-of-memory crash back.'),
  oc(4245, 'fix(collector): limit the number of WAL restore workers', '2026-12-02', 'The collector held up to 17 decoded snapshots in memory while restoring its write-ahead log at startup. Added a configurable worker limit to cut the memory peak.'),
  {
    repo: 'fCC/contribute',
    number: 1428,
    title: 'docs: add note for WSL users on installing Playwright build tools',
    date: '2026-07-10',
    note: 'Contributor docs: the extra setup step WSL users need before Playwright runs.',
    href: 'https://github.com/freeCodeCamp/contribute/pull/1428',
  },
  fcc(67055, 'fix(curriculum): update focus style instructions and add outline test in job application form lab', '2026-05-11', 'The required-field border was hidden behind the browser’s default focus outline. Clarified the user story and added an outline test.'),
  fcc(67044, 'fix(curriculum): repair failing border test in form step 35', '2026-05-04', 'Fixed a broken border test so it validates student submissions correctly.'),
  fcc(67087, 'fix(curriculum): add accessibility concern notes for accesskey in lecture', '2026-04-26', 'Added notes on why the accesskey attribute can hurt accessibility.'),
  fcc(67039, 'fix(client): debounce challenge submissions', '2026-04-24', 'Rapid clicks could submit a challenge several times. Debounced the submission handler.'),
  fcc(67099, 'fix(curriculum): update JS string quotes to double quotes', '2026-04-24', 'Standardized string quotes across curriculum files.'),
  fcc(66971, 'fix(curriculum): clarify step 9 instructions in emoji reactor workshop', '2026-04-21', 'Reworded step 9 to reduce learner confusion.'),
  fcc(66965, 'fix(curriculum): repair failing tests for doubly linked list challenge', '2026-04-20', 'Repaired the challenge’s automated tests so learners can validate their solutions.'),
  fcc(66935, 'fix(curriculum): clarify async/await explanation in lecture content', '2026-04-14', 'Clarified how async/await is explained in the lecture.'),
  {
    repo: 'Meshery',
    number: 17404,
    title: '[Docs] Added missing image in the docs',
    date: '2026-02-11',
    note: 'Restored a missing image on a docs page.',
    href: 'https://github.com/meshery/meshery/pull/17404',
  },
  {
    repo: 'Layer5',
    number: 7552,
    title: '[News] Meshery v1.0 launches at KubeCon EU',
    date: '2026-03-25',
    note: 'Wrote the news article on Meshery v1.0’s governance-first launch at KubeCon EU.',
    href: 'https://github.com/layer5io/layer5/pull/7552',
  },
];

// Open and in review (checked against GitHub on 2026-12-06).
export const openPullRequests: PR[] = [
  oc(4275, 'feat(collector): make dcgm-exporter discovery configurable', '2026-12-05'),
  oc(4273, 'fix(cmd): exit non-zero when cost-model fails to start', '2026-12-05'),
  oc(4271, 'feat(auth): identify users from a trusted proxy and add GET /me', '2026-12-05'),
  oc(4268, 'fix(prometheus-source): apply the cluster filter to GPU usage queries', '2026-12-05'),
  oc(328, 'fix(assets): show real carbon estimates instead of cost × 0.5', '2026-12-05', undefined, 'opencost-ui'),
  oc(326, 'fix: keep stacked cloud cost bars inside the chart', '2026-12-05', undefined, 'opencost-ui'),
  oc(325, 'feat: show GPU efficiency in the allocation table', '2026-12-05', undefined, 'opencost-ui'),
  oc(323, 'ci: run unit tests in Build/Test', '2026-12-05', undefined, 'opencost-ui'),
  oc(403, 'feat: add opencost.exporter.collectorDataSource.restoreWorkers', '2026-12-02', undefined, 'opencost-helm-chart'),
  { repo: 'Supabase', number: 54692, title: 'fix(studio): bill all io2 IOPS when estimating a switch to gp3', date: '2026-12-05', href: 'https://github.com/supabase/supabase/pull/54692' },
  { repo: 'Supabase', number: 54686, title: 'fix(studio): recover the column privileges page after a failed apply', date: '2026-12-05', href: 'https://github.com/supabase/supabase/pull/54686' },
  { repo: 'Supabase', number: 54685, title: 'fix(studio): keep quoted keyword table names in SQL autocomplete', date: '2026-12-05', href: 'https://github.com/supabase/supabase/pull/54685' },
  { repo: 'Next.js', number: 89618, title: 'fix(segment-cache): bypass cache for middleware redirect responses', date: '2026-02-07', href: 'https://github.com/vercel/next.js/pull/89618' },
];

export const fccAllMerged =
  'https://github.com/freeCodeCamp/freeCodeCamp/pulls?q=is%3Apr+author%3AAyushK5ingh+is%3Amerged';

export const education = {
  school: 'Ajay Kumar Garg Engineering College',
  university: 'Dr. A.P.J. Abdul Kalam Technical University',
  degree: 'B.Tech, Information Technology',
  place: 'Ghaziabad',
  start: 'Nov 2022',
  end: 'May 2026',
  coursework: ['Computer Networks', 'Object-Oriented Programming', 'DBMS'],
};

export const achievements = [
  'Pre-selected for Google Summer of Code (GSoC).',
  '300+ algorithmic problems solved on LeetCode and CodeChef, in C++.',
];

export const certifications = [
  'JPMorgan Chase Software Engineering (Forage)',
  'Full Stack Web Development (Sheryians)',
  'Data Science (Infosys Springboard)',
];

export const toolbox: { group: string; items: string[] }[] = [
  { group: 'AI', items: ['Anthropic API', 'Claude Code', 'OpenAI API', 'LLM integration', 'Agent workflows (Inngest)', 'Code sandboxes (E2B)', 'Multi-model routing'] },
  { group: 'Languages', items: ['TypeScript', 'JavaScript', 'Go', 'Python', 'C++', 'Java'] },
  { group: 'Frontend', items: ['React', 'Next.js', 'Redux', 'Context API', 'Tailwind CSS', 'HTML/CSS', 'Figma'] },
  { group: 'Backend', items: ['Node.js', 'Express', 'Bun', 'tRPC', 'GraphQL', 'REST', 'Socket.io', 'Drizzle', 'OAuth / RBAC'] },
  { group: 'Data', items: ['PostgreSQL', 'MongoDB', 'MySQL', 'Redis'] },
  { group: 'ML', items: ['Python', 'pandas', 'NumPy', 'scikit-learn', 'Isolation Forest', 'openpyxl'] },
  { group: 'Testing', items: ['Playwright', 'Jest', 'Vitest', 'Cypress', 'Postman', 'TDD'] },
  { group: 'Infra', items: ['Docker', 'GitHub Actions', 'Jenkins', 'SonarQube', 'Git'] },
  { group: 'Concepts', items: ['Data structures & algorithms', 'System design', 'Microservices', 'OOP', 'Agile'] },
];

// Finale "spec sheet": callouts drawn around the 3D car. `anchor` is the part of the car
// each leader line points at (nose, cockpit, rear, side, frontWheel, rearWheel).
export const specSheet: { anchor: string; side: 'left' | 'right'; label: string; value: string }[] = [
  { anchor: 'rear', side: 'left', label: 'Power unit', value: 'TypeScript · Go · Python · Java · Node.js' },
  { anchor: 'side', side: 'left', label: 'Telemetry', value: 'PostgreSQL · Redis · MongoDB' },
  { anchor: 'rearWheel', side: 'left', label: 'Laps', value: '205+ commits · 40k+ lines since Aug 2026' },
  { anchor: 'nose', side: 'right', label: 'Aero package', value: 'Next.js · React · Tailwind CSS' },
  { anchor: 'cockpit', side: 'right', label: 'Pit wall', value: 'Anthropic API · Claude Code · OpenAI API' },
  { anchor: 'frontWheel', side: 'right', label: 'Podiums', value: '14 open-source PRs merged · OpenCost, freeCodeCamp' },
];

