---
title: Vero
kicker: Case study · Side project
summary: An app builder you talk to. Describe what you want, and Vero generates the code, runs it in an isolated cloud sandbox, and shows you a live preview.
year: '2026'
role: 'Solo: design, frontend, backend, infra'
order: 1
cover: ../../assets/work/vero.png
coverAlt: Vero’s home screen, with a prompt box asking what you want to build and starter ideas below it.
stack: [Next.js 15, React 19, tRPC, TanStack Query, Zod, Prisma, PostgreSQL, E2B, Inngest Agent Kit, Docker, Clerk, Tailwind v4, shadcn/ui]
links:
  - { label: Live demo, href: 'https://veroo-ai.vercel.app/' }
  - { label: Source, href: 'https://github.com/AyushK5ingh/vero' }
---


## The problem

Asking a model for code is easy. Running that code safely, and showing the result in seconds, is the hard part. AI-generated code is untrusted by definition, and a generation can take far longer than an HTTP request should stay open.

## How a request flows

<ol class="flow">
  <li><span><strong>Prompt</strong>You describe the app in a chat interface built with React 19, Tailwind v4 and shadcn/ui.</span></li>
  <li><span><strong>Orchestrate</strong>An Inngest Agent Kit workflow takes over. Generation runs as a long-lived, multi-step job instead of a single request.</span></li>
  <li><span><strong>Generate</strong>The agent calls the model. Any OpenAI-compatible provider works, including Amazon Bedrock.</span></li>
  <li><span><strong>Execute</strong>The code is written into an E2B cloud sandbox built from a Docker image, isolated from the app server.</span></li>
  <li><span><strong>Preview</strong>The sandbox exposes a live URL, and the chat shows the running app next to the conversation.</span></li>
</ol>

## Decisions worth explaining

**Sandboxes, not my server.** Generated code never runs in the same process or machine as the app. E2B gives each generation a disposable environment, so a bad or malicious output can only break its own sandbox.

**A workflow engine instead of a long request.** Multi-step generation doesn't fit serverless request timeouts. Moving it into Inngest made the steps retryable and observable, and the UI simply reflects job state.

**Types from database to button.** tRPC, Zod and Prisma mean the shape of a project or message is defined once. If the schema changes, the client stops compiling instead of failing at runtime. TanStack Query handles caching and refetching on the client.

**Provider-agnostic models.** The model layer speaks the OpenAI-compatible API, so switching providers is configuration, not a rewrite.

## What it does today

- Chat-driven generation with instant feedback on every run
- Persistent, multi-project workspaces per user (auth via Clerk)
- Live previews of generated apps running in isolated sandboxes
