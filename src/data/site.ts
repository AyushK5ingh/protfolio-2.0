// Single source of truth for profile content.
// Every claim here maps to the resume (Dec 2026), GitHub, or a merged PR.
// Edit this file to update the site; components read from it.

export const profile = {
  name: 'Ayush Kumar Singh',
  shortName: 'Ayush',
  role: 'Software engineer',
  location: 'Bengaluru, India',
  timezone: 'Asia/Kolkata',
  email: 'ayushks1602@gmail.com',
  url: 'https://www.ayushk5ingh.tech',
  resume: 'https://drive.google.com/file/d/1_DXBJJjtbSq97SvSdv6LX98GWWdWXGIX/view?usp=drive_link',
  description:
    'Ayush Kumar Singh is a full-stack engineer working on product code, test infrastructure and CI. SDE intern at GoComet, previously Nestlé India.',
  socials: [
    { label: 'GitHub', handle: 'AyushK5ingh', href: 'https://github.com/AyushK5ingh' },
    { label: 'LinkedIn', handle: 'ayushk5ingh', href: 'https://linkedin.com/in/ayushk5ingh' },
    { label: 'LeetCode', handle: 'AyushK5ingh', href: 'https://leetcode.com/u/AyushK5ingh/' },
    { label: 'X', handle: '@AyushK5ingh', href: 'https://x.com/AyushK5ingh' },
  ],
};

// Running strip under the hero. Every figure comes from the resume or GitHub.
export const ticker: { value: string; label: string }[] = [
  { value: '2,150+', label: 'nightly tests tracked' },
  { value: '190+', label: 'Playwright tests written' },
  { value: '60', label: 'flaky CI tests stabilized' },
  { value: '10', label: 'open-source PRs merged' },
  { value: '93.8%', label: 'F1 on unlabeled data' },
  { value: '344k+', label: 'records checked' },
  { value: '300+', label: 'DSA problems in C++' },
  { value: 'GSoC', label: 'pre-selected' },
];

export const now = {
  updated: 'Dec 2026',
  items: [
    'Writing Playwright suites and CI tooling for GoComet’s logistics platform.',
    'Contributing to open source: freeCodeCamp, Layer5 and Meshery so far.',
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
      'I work on the tooling that tells the team whether the product still works: tests, the dashboard that tracks them, and automation around pull requests.',
    points: [
      'Contributed to QA Run Board, the team’s test-analytics platform (Next.js, TypeScript, PostgreSQL). It tracks 2,150+ nightly tests, ingests results from Jenkins and GitHub Actions, and gates access with Google OAuth.',
      'Built an LLM-powered PR review bot in Node.js on the Anthropic API. It reviews every PR against a shared rulebook, with cost guardrails so a large diff can’t run up the bill. Also wrote a Claude Code skill that turns a regression sheet into a ready-to-review PR.',
      'Designed an API-driven Playwright framework for Track AWB and Teleport Guarantee: 190+ new tests, 60 flaky CI tests stabilized, 4 real product bugs caught.',
    ],
    metrics: [
      { value: '2,150+', label: 'nightly tests tracked' },
      { value: '190+', label: 'new Playwright tests' },
      { value: '60', label: 'flaky tests stabilized' },
    ],
    stack: ['TypeScript', 'Next.js', 'PostgreSQL', 'Playwright', 'Node.js', 'Anthropic API', 'Jenkins', 'GitHub Actions'],
  },
  {
    company: 'Nestlé India',
    title: 'Full Stack ML Intern',
    team: 'Data Quality & Governance',
    place: 'Gurugram',
    start: 'Apr 2025',
    end: 'Jul 2025',
    summary:
      'Enterprise data arrives messy and unlabeled. I built a system that finds the bad cells without anyone labeling them first.',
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
    line: 'Describe an app in chat, watch it get built and run in a sandbox.',
    stack: ['Next.js 15', 'React 19', 'tRPC', 'PostgreSQL', 'E2B', 'Inngest'],
    repo: 'https://github.com/AyushK5ingh/vero',
    demo: 'https://veroo-ai.vercel.app/',
  },
  {
    slug: 'echowealth',
    preview: 'echowealth.png',
    name: 'EchoWealth',
    year: '2025',
    line: 'Personal finance API with a chatbot that actually knows your numbers.',
    stack: ['Node.js', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker'],
    repo: 'https://github.com/AyushK5ingh/EchoWealth',
    demo: 'https://ai-finance-rust.vercel.app/',
  },
  {
    slug: 'anomaly-detection',
    name: 'Anomaly detection',
    year: '2025',
    line: 'Rules + Isolation Forest to find bad data without labels. Built at Nestlé.',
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
export const pullRequests: PR[] = [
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
  { group: 'Languages', items: ['TypeScript', 'JavaScript', 'Go', 'Python', 'C++', 'Java'] },
  { group: 'Frontend', items: ['React', 'Next.js', 'Redux', 'Context API', 'Tailwind CSS', 'HTML/CSS', 'Figma'] },
  { group: 'Backend', items: ['Node.js', 'Express', 'Bun', 'tRPC', 'GraphQL', 'REST', 'Socket.io', 'Drizzle', 'OAuth / RBAC'] },
  { group: 'Data', items: ['PostgreSQL', 'MongoDB', 'MySQL', 'Redis'] },
  { group: 'ML', items: ['Python', 'pandas', 'NumPy', 'scikit-learn', 'Isolation Forest', 'openpyxl'] },
  { group: 'Testing', items: ['Playwright', 'Jest', 'Vitest', 'Cypress', 'Postman', 'TDD'] },
  { group: 'Infra', items: ['Docker', 'GitHub Actions', 'Jenkins', 'SonarQube', 'Git'] },
  { group: 'AI', items: ['Anthropic API', 'Claude Code', 'OpenAI API'] },
  { group: 'Concepts', items: ['Data structures & algorithms', 'System design', 'Microservices', 'OOP', 'Agile'] },
];
