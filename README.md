[![Buildathon 2026 by Studio1 README banner](https://www.buildathon.studio1hq.com/brand-kit/readme-banner.jpg)](https://www.buildathon.studio1hq.com)

# DigiKhata — Digital Khata for Neighbourhood Retail (PS-02)

![Track: Path 1 (Product)](https://img.shields.io/badge/Track-Path%201%20%7C%20Product-blue)
![PS-02](https://img.shields.io/badge/Problem-PS--02%20Digital%20Khata-success)
![Memory: Geniffy](https://img.shields.io/badge/Memory-Geniffy-purple)
![Deadline: 19 Dec 2026](https://img.shields.io/badge/Buildathon%202026-Studio1-orange)

A mobile-first digital khata and AI memory assistant for neighbourhood kirana and retail shopkeepers. Shopkeepers paste or receive WhatsApp/SMS-style messages in **English, Hindi (`हिन्दी`), Hinglish, Marathi (`मराठी`), and Gujarati (`ગુજરાતી`)**, review ambiguous or unpriced entries via a confirmation loop, track immutable udhaar (credit) balances in **SQLite**, and rely on **Geniffy** for isolated, persistent long-term shopkeeper memory across sessions.

> **Buildathon Note:** Built during the **12–19 Dec 2026** online build period for **Buildathon 2026 by Studio1** (no pre-existing DigiKhata codebase; open-source libraries and synthetic demo fixtures only). Connected to Geniffy over MCP during development.

---

## Demo

- **Interactive Playground (`/`)**: Try parsing Hinglish, Devanagari Hindi, Marathi, Gujarati, and ambiguous customer messages right on the landing page, or launch a one-click live demo via **Try demo**.
- **3-Minute Save-and-Return Walkthrough**: `[Add 3-minute demo video link showing Save -> Return -> Retrieve -> Continue]`
- **Live Deployment**: `[Add live Vercel deployment URL]`
- **Slides (optional)**: `[Add presentation link or docs/slides.pdf]`

---

## The Problem

Neighbourhood kirana and retail stores run on informal WhatsApp/SMS messages like:
- *"Sharma ji: bhaiya 2 kg atta, 1 litre tel likha lena"*
- *"Rekha didi: 200 de diye"*
- *"मनोज जी: भैया दो किलो चीनी और एक पैकेट चाय पत्ती उधार लिख लेना"*
- *"मीना जी: दादा दोन किलो तांदूळ आणि अर्धा किलो साखर खात्यावर लिहा"*
- *"રેખા દીદી: ૨૦૦ રૂપિયા UPI થી જમા કર્યા છે"*

Paper notebooks and ad-hoc chat threads break down quickly:
1. **Unstructured multilingual orders**: Mixed Hinglish, Devanagari (Hindi & Marathi), Gujarati script/numerals (`૦–૯`), regional number words (`aadha`, `ardha`, `dedh`, `dhai`, `paanch`, `don`), and missing item prices cause silent ledger errors if guessed automatically.
2. **Name & habit loss across shifts/sessions**: Remembering that *"Sharma uncle"* refers to *R.K. Sharma* (not *Deepak Sharma*), or that *Rekha didi* prefers UPI, normally vanishes between sessions.
3. **Money drift**: Storing balances inside LLM memory leads to hallucinations; balances must remain deterministic and auditable.

---

## What We Built

**DigiKhata** pairs an **immutable SQLite double-entry-style ledger** (source of truth for all rupee figures) with **Geniffy per-shopkeeper isolated spaces** (`client.space(f"user_{user_id}")`) for long-term conversational context:

- **Multilingual Intake & Confirmation Loop**: Supports English, Hindi, Hinglish, Marathi, and Gujarati (both via optional Gemini/OpenAI/Anthropic extraction and a deterministic offline rule parser). Extracts customer, items, quantities, units, stated prices, order/payment/query intent, credit vs. paid mode, and confidence. Whenever confidence is low, the customer is ambiguous, or a price is missing, a **Confirm Card** prompts the shopkeeper instead of guessing.
- **Immutable Ledger Math**: `balances = SUM(debits) - SUM(credits)` over `ledger_entries`. Corrections append new adjustment entries (`adjustment_debit` / `adjustment_credit`) rather than overwriting history.
- **4-Language Mobile UI & WhatsApp Reminders**: Switch the interface and editable polite payment-reminder drafts between **English**, **हिन्दी**, **मराठी**, and **ગુજરાતી** with one tap.
- **Recall -> Respond -> Remember Assistant**: Grounded in live `<ledger_truth>` from SQLite and `<memory>` from `mem.briefing(cue=...)` + `mem.context_full()` / `mem.search()`. Only user messages are stored via `mem.memories.add(...)`; assistant replies are never saved as facts.
- **Privacy, Auth & Cloud Sync**: Email/password session cookies (`HttpOnly`, HMAC-SHA256) plus optional **Firebase Auth (Login with Google & Email/Password)** verified server-side via Google public keys (`POST /api/auth/firebase`), optional Cloud Firestore mirroring (`shops/{uid}/...`), masked phone numbers, "What do you remember?", `mem.memories.correct(...)`, and a "Forget Me" flow calling `client.forget_space(...)` + clearing local SQLite (and Firestore mirror) data.
- **Graceful Degradation**: If Geniffy is unreachable or `GENIFFY_API_KEY` is unset, every Geniffy call logs cleanly (including `X-Request-ID`) and the SQLite khata ledger keeps working without interruption.

---

## How Geniffy Is Used

| Responsibility | SDK / Pattern | Exact File & Lines |
| --- | --- | --- |
| **Client Singleton** (`GENIFFY_API_KEY` env-only, 1 per process) | `Geniffy(api_key=settings.geniffy_api_key, ...)` | [`backend/app/services/geniffy_service.py#L27-L44`](backend/app/services/geniffy_service.py#L27-L44) |
| **Space Scoping** (session-only `user_id`, never body/query/headers) | `client.space(f"user_{uid}")` + `get_current_user` | [`backend/app/services/geniffy_service.py#L47-L60`](backend/app/services/geniffy_service.py#L47-L60), [`backend/app/auth.py#L119-L152`](backend/app/auth.py#L119-L152) |
| **Briefing & Recall** (`<memory>` injection + fallback) | `mem.briefing(cue=...)`, `mem.context_full(...)`, `mem.search(...)`, `mem.memories.list(...)` | [`backend/app/services/geniffy_service.py#L116-L255`](backend/app/services/geniffy_service.py#L116-L255), [`backend/app/services/assistant.py#L235-L293`](backend/app/services/assistant.py#L235-L293), [`backend/app/services/extractor.py#L913-L936`](backend/app/services/extractor.py#L913-L936), [`backend/app/routers/memory_router.py#L27-L81`](backend/app/routers/memory_router.py#L27-L81) |
| **Remember** (`memories.add` user-only + `sources.wait`) | `mem.memories.add(messages=[{"role": "user", "content": ...}])`, `mem.sources.wait(source.id)` | [`backend/app/services/geniffy_service.py#L258-L296`](backend/app/services/geniffy_service.py#L258-L296), [`backend/app/routers/intake_router.py#L122-L133`](backend/app/routers/intake_router.py#L122-L133), [`backend/app/services/assistant.py#L301-L309`](backend/app/services/assistant.py#L301-L309) |
| **Correct a Memory** | `mem.memories.correct(int(memory_id), corrected_text)` | [`backend/app/services/geniffy_service.py#L299-L313`](backend/app/services/geniffy_service.py#L299-L313), [`backend/app/routers/memory_router.py#L84-L98`](backend/app/routers/memory_router.py#L84-L98) |
| **Forget Space** (+ local SQLite cleanup) | `client.forget_space(space)` + `wipe_shopkeeper_ledger_data` | [`backend/app/services/geniffy_service.py#L316-L330`](backend/app/services/geniffy_service.py#L316-L330), [`backend/app/routers/memory_router.py#L101-L123`](backend/app/routers/memory_router.py#L101-L123) |
| **Error Handling & `X-Request-ID` Logging** | Catches `GeniffyError`, logs `exc.request_id`, keeps SQLite alive | [`backend/app/services/geniffy_service.py#L75-L113`](backend/app/services/geniffy_service.py#L75-L113) |

---

## Tech Stack

- **Backend**: Python 3.11+ (tested on 3.12), FastAPI, Uvicorn, SQLite (`sqlite3`, WAL mode), Geniffy Python SDK (`>=0.7.0`), `google-auth` (Firebase ID token verification), `httpx`
- **Frontend**: React 18, Vite (`@vitejs/plugin-react`), Tailwind CSS, `lucide-react`, Firebase Web SDK (optional Auth + Firestore mirror)
- **Deployment**: Vercel Services (`vercel.json`, FastAPI `backend/main.py` + Vite static frontend)

---

## Local Setup

### 1. Backend
```bash
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r backend/requirements.txt
cp .env.example .env
```
Edit `.env` (gitignored) and configure:
- `GENIFFY_API_KEY=gnf_live_your_key_here` (required for Geniffy memory; SQLite works even if omitted)
- `SESSION_SECRET` (random hex string, e.g. `python -c "import secrets; print(secrets.token_hex(32))"`)
- Optional LLM extraction/chat: set `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY` (leave unset or set `LLM_PROVIDER=fallback` to use deterministic multilingual rules)
- Optional Firebase token verification: set `FIREBASE_PROJECT_ID`

Start the FastAPI backend:
```bash
uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend
```bash
cd frontend
npm install
# Optional: enable Login with Google & Firestore mirror
cp .env.example .env.local
npm run dev -- --port 5173
```
Open `http://localhost:5173/` (`frontend/vite.config.js` proxies `/api/*` requests to `http://127.0.0.1:8000`).

### 3. Demo Credentials (Synthetic Seed Data)
- **Shopkeeper 1 (default 1-click Try Demo)**: `ramesh@kirana-demo.in` / `demo1234` (space `user_1`)
- **Shopkeeper 2 (isolation demo)**: `sunita@provision-demo.in` / `demo1234` (space `user_2`)

---

## Verification & Tests

Run the Geniffy round-trip, space isolation, ledger balance, Firebase exchange, and multilingual extraction suite from the repo root:
```bash
python tests/test_memory.py
```

Build the frontend production bundle:
```bash
cd frontend && npm run build
```

---

## How It Works

```mermaid
flowchart LR
    UI["Mobile-First React + Tailwind UI\n(EN / हिन्दी / मराठी / ગુજરાતી)"] -->|"Signed HTTP-only Cookie"| API["FastAPI Backend"]

    subgraph Auth["Session & Isolation"]
        API -->|"Cookie or Firebase ID Token -> user_id"| Guard["get_current_user()"]
    end

    subgraph Ledger["SQLite (Money Source of Truth)"]
        Guard -->|"Scoped by shopkeeper_id"| DB[("SQLite: customers, orders,\norder_items, ledger_entries")]
    end

    subgraph Memory["Geniffy SDK (Context Layer)"]
        Guard -->|"client.space(f'user_{user_id}')"| GWrap["Geniffy Singleton Wrapper"]
        GWrap -->|"RECALL: briefing(cue) / context() / search()"| GCloud[("Geniffy Cloud\nIsolated Space per Shopkeeper")]
        GWrap -->|"REMEMBER: memories.add(messages=[user])"| GCloud
        GWrap -->|"CONTROLS: correct() / forget_space()"| GCloud
    end

    API -->|"Confirm Card (low confidence / missing price / ambiguous)"| UI
```

---

## Limitations & Next Steps

1. **Production WhatsApp Intake**: Replace manual paste with a **WhatsApp Business Cloud API** webhook verifying `X-Hub-Signature-256` and routing inbound messages directly into the shopkeeper's pending confirmation queue.
2. **Voice Notes (Hindi / Marathi / Gujarati)**: Transcribe WhatsApp voice notes (`audio/ogg`) before running the same extraction + confirmation loop.
3. **Production Deployment Persistence**: Replace ephemeral serverless `/tmp` SQLite storage on Vercel with a managed persistent database (e.g. Postgres / Turso) while keeping Firestore rules restricted to `request.auth.uid == uid`.

```

---

## Limitations & Next Steps

1. **Production WhatsApp Intake**: Replace manual paste with a **WhatsApp Business Cloud API** webhook verifying `X-Hub-Signature-256` and routing inbound messages directly into the shopkeeper's pending confirmation queue.
2. **Voice Notes (Hindi / Marathi / Gujarati)**: Transcribe WhatsApp voice notes (`audio/ogg`) before running the same extraction + confirmation loop.
3. **Production Deployment Persistence**: Replace ephemeral serverless `/tmp` SQLite storage on Vercel with a managed persistent database (e.g. Postgres / Turso) while keeping Firestore rules restricted to `request.auth.uid == uid`.