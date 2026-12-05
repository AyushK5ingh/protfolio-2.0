---
title: EchoWealth
kicker: Case study · Side project
summary: A personal-finance backend with a chatbot that answers from your real transactions, not generic advice.
year: '2025'
role: 'Solo: API design, data pipeline, AI integration'
order: 2
cover: ../../assets/work/echowealth.png
coverAlt: EchoWealth’s landing page, with a dashboard preview showing income, expenses, balance and a monthly budget bar.
stack: [Node.js, TypeScript, Express, PostgreSQL, Redis, Docker, JWT, OpenAI, Groq, GitHub Models]
metrics:
  - { value: '9', label: 'API route groups' }
  - { value: '6+', label: 'AI models orchestrated' }
  - { value: '3', label: 'model providers' }
links:
  - { label: Live demo, href: 'https://ai-finance-rust.vercel.app/' }
  - { label: Source, href: 'https://github.com/AyushK5ingh/EchoWealth' }
---


## The problem

Finance chatbots usually know nothing about you. For the advice to be useful, the model needs your own expenses, income, budgets and goals as context, and that means the data underneath has to be clean and the API in front of it has to be secure.

## The API

An Express REST API in TypeScript with **9 route groups**: expenses, income, budgets, goals, analytics and the supporting resources around them.

Security is handled in middleware across every route group:

- JWT access and refresh tokens, so short-lived access tokens can be rotated without logging users out
- Helmet for security headers, rate limiting, CORS, response compression
- Tuned PostgreSQL connection pooling, with Redis in front for hot reads

## Getting data in

Nobody types in every transaction, so most data arrives in bulk:

<ol class="flow">
  <li><span><strong>Upload</strong>A raw CSV bank statement, or a photo of a receipt.</span></li>
  <li><span><strong>Parse</strong>Receipts go through OCR. CSV bank statements are parsed row by row.</span></li>
  <li><span><strong>Normalize</strong>Everything is mapped into one transaction schema and categorized.</span></li>
  <li><span><strong>Use</strong>Normalized data feeds the analytics endpoints and the chatbot’s context.</span></li>
</ol>

## The chatbot

The assistant orchestrates **6+ models**, including GPT-4o, DeepSeek-V3 and Llama 3.3 70B, across OpenAI, Groq and GitHub Models. Spreading the work across providers also means the chatbot isn’t tied to a single vendor.

It keeps persistent chat history and pulls the user’s own financial data into context, so its answers and forecasts are based on the user’s real numbers.
