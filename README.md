# 💶 Family Expenses Manager & Real-Time Telegram Bot

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg?logo=typescript)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19.0-61DAFB.svg?logo=react)](https://react.dev/)
[![TailwindCSS](https://img.shields.io/badge/TailwindCSS-v4.0-38B2AC.svg?logo=tailwind-css)](https://tailwindcss.com/)
[![Express](https://img.shields.io/badge/Express-4.21-lightgrey.svg?logo=express)](https://expressjs.com/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED.svg?logo=docker)](https://www.docker.com/)
[![Render](https://img.shields.io/badge/Deploy-Render.com-46E3B7.svg?logo=render)](https://render.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A modern, production-ready full-stack household budget tracker and expenses manager integrated with an interactive **Telegram Bot**. Built for couples and families to record expenses in seconds on the go, track monthly budgets, balance shared payments, and visualize spending trends with real-time bidirectional synchronization.

---

## 📸 System Architecture

```text
 ┌─────────────────────────┐               ┌─────────────────────────┐
 │   Telegram Users (App)  │               │   Desktop & Mobile Web  │
 │  (Add expenses on go)   │               │   (Real-Time Analytics) │
 └────────────┬────────────┘               └────────────┬────────────┘
              │ Long Polling / Webhook                  │ HTTP / SSE
              ▼                                         ▼
 ┌───────────────────────────────────────────────────────────────────┐
 │                      Node.js / Express Server                     │
 │  ┌─────────────────────────────────────────────────────────────┐  │
 │  │                  Telegram Bot Engine                        │  │
 │  │  • Natural language parser (English / Persian numbers)      │  │
 │  │  • Interactive Inline Keyboards & Custom Menus              │  │
 │  │  • Rolling-deploy collision guard (auto-retry backoff)       │  │
 │  └──────────────────────────────┬──────────────────────────────┘  │
 │                                 │                                 │
 │  ┌──────────────────────────────▼──────────────────────────────┐  │
 │  │                   Atomic JSON Database                      │  │
 │  │  • Instant file persistence                                 │  │
 │  │  • Server-Sent Events (SSE) live broadcast engine           │  │
 │  └─────────────────────────────────────────────────────────────┘  │
 └───────────────────────────────────────────────────────────────────┘
```

---

## ✨ Key Features

### 🤖 Telegram Bot Integration
- **Quick Natural Language Entry:** Send messages like `45 groceries` or `12.5 coffee` — the bot automatically parses amounts, detects categories via smart keyword mapping, and logs the expense instantly.
- **Interactive Persian & English UI:** Rich inline keyboards with one-tap category pickers, partner selection, and pagination for past expenses.
- **On-Demand Financial Reports:** Instant commands for monthly spending breakdowns, budget health checks, and 50/50 fair share balance calculations.
- **Zero-Conflict Rolling Deployment:** Built-in connection manager detects container handovers during zero-downtime updates and retries gracefully, preventing Telegram HTTP 409 Conflict errors.

### 📊 Modern Web Dashboard
- **Live Bidirectional Sync:** Any purchase added via Telegram appears immediately on the web interface via **Server-Sent Events (SSE)** without needing a page refresh.
- **Budget Health & Threshold Warnings:** Visual progress rings alerting users when monthly spending surpasses 85% of the allocated budget.
- **Category Analytics & Partner Breakdown:** Interactive charts illustrating spending distribution across categories and partner contributions.
- **In-Browser Telegram Simulator:** Test bot interactions, button callbacks, and parsing logic directly in the web UI without needing a live bot token.
- **Data Export & Backup:** One-click JSON database backups and restores.

### 🔒 Enterprise Security & Privacy Design
- **Zero Hardcoded Secrets:** All credentials, tokens, partner names, and budget configurations are injected through environment variables.
- **Git-Ignored Runtime Storage:** Local databases and environment files are strictly excluded from version control to prevent accidental data leakage.

---

## 🛠️ Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Canvas Confetti.
- **Backend:** Node.js 22, Express 4, TypeScript (`tsx`), Server-Sent Events (SSE).
- **Bot Engine:** Telegram Bot API (Direct HTTPS Long Polling & Webhooks).
- **Packaging & DevOps:** Docker (Alpine multi-stage build), Render Web Service.

---

## 🚀 Getting Started (Local Development)

### 1. Prerequisites
- [Node.js](https://nodejs.org/) v20 or higher
- [npm](https://www.npmjs.com/) v10 or higher
- (Optional) A Telegram Bot Token from [@BotFather](https://t.me/BotFather)

### 2. Clone and Install
```bash
git clone https://github.com/your-username/family-expenses-telegram-bot.git
cd family-expenses-telegram-bot
npm install
```

### 3. Configure Environment Variables
Copy the template configuration file:
```bash
cp .env.example .env
```
Open `.env` and fill in your configuration:
```env
PORT=3000
NODE_ENV=development

# Telegram Bot Credentials
TELEGRAM_BOT_TOKEN="your_bot_token_from_botfather"
TELEGRAM_BOT_USERNAME="your_bot_username"

# Household Settings
PARTNER_1_NAME="Alex"
PARTNER_2_NAME="Jordan"
DEFAULT_CURRENCY="€"
MONTHLY_BUDGET=1100
ENABLE_BOT_POLLING="true"
```

### 4. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser to view the dashboard.

---

## 🐳 Docker Deployment

The application includes an optimized multi-stage `Dockerfile` suitable for production hosting:

```bash
# Build the Docker image
docker build -t family-expenses-bot .

# Run the container
docker run -d \
  -p 3000:3000 \
  -e TELEGRAM_BOT_TOKEN="your_token" \
  -e TELEGRAM_BOT_USERNAME="your_bot_username" \
  -e PARTNER_1_NAME="Partner 1" \
  -e PARTNER_2_NAME="Partner 2" \
  --name expenses-app \
  family-expenses-bot
```

---

## ☁️ Deploying to Render.com (24/7 Free Cloud Hosting)

1. **Fork or Push** this repository to your GitHub account.
2. Sign in to **[Render.com](https://render.com/)** and click **New +** -> **Web Service**.
3. Connect your GitHub repository.
4. Configure service settings:
   - **Environment:** `Docker`
   - **Branch:** `main`
   - **Region:** Frankfurt (EU) or Oregon (US)
   - **Plan:** Free
5. In the **Environment Variables** section, add:
   | Key | Value | Description |
   |---|---|---|
   | `RENDER` | `true` | Enables 24/7 Telegram Long Polling |
   | `TELEGRAM_BOT_TOKEN` | `123456:ABC-DEF...` | Your Telegram Bot Token |
   | `TELEGRAM_BOT_USERNAME` | `YourBotName` | Telegram Bot Username |
   | `PARTNER_1_NAME` | `Reza` | Name for first household partner |
   | `PARTNER_2_NAME` | `Mozhdeh` | Name for second household partner |
   | `DEFAULT_CURRENCY` | `€` | Currency symbol |
   | `MONTHLY_BUDGET` | `1100` | Monthly spending limit |
   | `UPSTASH_REDIS_REST_URL` | `https://...upstash.io` | Upstash Redis Cloud Database REST URL |
   | `UPSTASH_REDIS_REST_TOKEN` | `your_token_here` | Upstash Redis Cloud Database REST Token |
6. Click **Deploy Web Service**. Render will automatically build the container and launch your bot 24/7 with permanent cloud persistence!

---

## 📱 Telegram Bot Commands

| Command | Action |
|---|---|
| `/start` | Open the main interactive keyboard and welcome guide |
| `/status` | Verify host server status, uptime, and connection mode |
| `/budget` | Display remaining budget, total spent, and percent used |
| `/report` | Generate a detailed monthly spending summary with category totals |
| `/last` | View the 5 most recent expenses with one-click pagination |
| `/share` | Calculate 50/50 fair share balance between partners |
| `/help` | Complete syntax guide for natural language entries |

---

## 📄 License

This project is open-source under the [MIT License](LICENSE). Feel free to use, modify, and distribute it for personal or commercial projects.
