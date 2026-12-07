---
title: AI tooling for an engineering team
kicker: Case study · GoComet
summary: An LLM reviewer on every pull request, a Claude Code skill that turns a regression sheet into a ready-to-review PR, and the full-stack QA platform underneath.
year: '2026'
role: 'Software Development Engineer Intern, Engineering'
order: 0
stack: [Anthropic API, Claude Code, Node.js, TypeScript, Next.js, PostgreSQL, GitHub Actions, Jenkins, Playwright]
metrics:
  - { value: '205+', label: 'commits shipped' }
  - { value: '40k+', label: 'lines of code' }
  - { value: '2,150+', label: 'nightly runs analysed' }
  - { value: '4', label: 'bugs caught pre-release' }
---

## The problem

GoComet builds an AI logistics platform, and its engineers spend a lot of time on two slow, repetitive jobs: reviewing pull requests and turning regression test cases into automated tests. Both follow written rules that people apply by hand, and both get skipped when a team is busy. My work was to take as much of that load off the team as I could, without lowering the bar.

## 1. A reviewer on every pull request

I built a PR review bot in Node.js on the Anthropic API. On every pull request it:

<ol class="flow">
  <li><span><strong>Reads the change</strong>It looks at the pull request as soon as it is opened.</span></li>
  <li><span><strong>Checks it against the rulebook</strong>The team's shared engineering rules are the reference, so the feedback is the team's own standard, not a model's taste.</span></li>
  <li><span><strong>Comments on the PR</strong>Findings land where the author already works, before a human reviewer looks.</span></li>
</ol>

Running a model on every PR gets expensive, so the bot has **cost guardrails on token spend**. That is what lets it run on every pull request instead of a hand-picked few.

## 2. From a spreadsheet row to a pull request

Regression cases live in a sheet: steps, expected result, priority, linked tickets. Automating them meant reading each row, checking the ticket, clicking through the app, writing the test and opening a PR. I wrote a Claude Code skill that does that whole loop, with a person approving each stage:

<ol class="flow">
  <li><span><strong>Ask first</strong>Which sheet, which rows and which environment. Nothing runs until the scope is confirmed.</span></li>
  <li><span><strong>Pick the rows</strong>Only rows not yet automated; rows marked done are checked against the existing tests before being skipped.</span></li>
  <li><span><strong>Read the tickets</strong>The linked story settles anything the sheet leaves unclear, and a row with an open bug is flagged instead of automated.</span></li>
  <li><span><strong>Walk it by hand</strong>Every row is clicked through on the real app, with a screenshot of each step, before any code is written.</span></li>
  <li><span><strong>Write and verify</strong>One test per high-priority row, run until it passes, then a review-ready pull request.</span></li>
</ol>

The point is not to skip the human checks. It is to make them fast, so the engineer reviews results instead of doing the clicking.

## 3. The platform underneath

I shipped full-stack features on **QA Run Board**, the internal platform that tracks every test run (Next.js, TypeScript, PostgreSQL):

- **Ingestion pipelines** from Jenkins and GitHub Actions, so every run reports to one place
- **Google OAuth** access control
- **Analytics across 2,150+ nightly runs**

I also designed an **API-driven Playwright framework** for two product lines. It caught **4 product bugs before release**.

## What I took from it

An AI tool earns its place when the team trusts its output. Both tools work from rules the team already agreed on, keep a person in the loop at the steps that matter, and put their results where engineers already look.
