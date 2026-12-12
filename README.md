# DigiKhata — Digital Khata for Neighbourhood Retail (PS-02)

A mobile-first digital khata and AI memory assistant for neighbourhood kirana and retail shopkeepers. Shopkeepers paste or receive WhatsApp/SMS-style messages in **English, Hindi, or Hinglish**, review ambiguous or unpriced entries via a confirmation loop, track immutable udhaar (credit) balances in **SQLite**, and rely on **Geniffy** for isolated, persistent long-term shopkeeper memory across sessions.

---

## Problem

Neighbourhood kirana and retail stores run on informal WhatsApp/SMS messages like:
- *"Sharma ji: bhaiya 2 kg atta, 1 litre tel likha lena"*
- *"Rekha didi: 200 de diye"*
- *"पाँच किलो चावल और आधा लीटर घी खाते में लिख दो"*

Paper notebooks and ad-hoc chat threads break down quickly:
1. **Unstructured multilingual orders**: Mixed Hinglish, Devanagari, Hindi number words (`aadha`, `dedh`, `dhai`, `paanch`), and missing item prices cause silent ledger errors if guessed automatically.
2. **Name & habit loss across shifts/sessions**: Remembering that *"Sharma uncle"* refers to *R.K. Sharma* (not *Deepak Sharma*), or that *Meena didi* prefers Sunday WhatsApp bills, normally vanishes between sessions.
3. **Money drift**: Storing balances inside LLM memory leads to hallucinations; balances must remain deterministic and auditable.

---

## Solution

**DigiKhata** pairs an **immutable SQLite double-entry-style ledger** (source of truth for all rupee figures) with **Geniffy per-shopkeeper isolated spaces** (`client.space(f"user_{user_id}")`) for long-term conversational context:

- **Multilingual Message Intake & Confirmation Loop**: Extracts customer, items, quantities, units, stated prices, order/payment/query intent, credit vs. paid mode, and confidence. Whenever confidence is low, the customer is ambiguous, or a price is missing, a **Confirm Card** prompts the shopkeeper instead of guessing. Only confirmed transactions touch SQLite.
- **Immutable Ledger Math**: `balances = SUM(debits) - SUM(credits)` over `ledger_entries`. Corrections append new adjustment entries (`adjustment_debit` / `adjustment_credit`) rather than overwriting history.
- **Recall → Respond → Remember Assistant**: Grounded in live `<ledger_truth>` from SQLite and `<memory>` from `mem.briefing(cue=...)` + `mem.context_full()` / `mem.search()`. Only user messages are stored via `mem.memories.add(...)`; assistant replies are never saved as facts.
- **Privacy & Memory Controls**: Per-shopkeeper space isolation (`user_{id}` derived strictly from a signed HTTP-only session cookie), masked phone numbers, "What do you remember?", `mem.memories.correct(memory_id, text)`, and a "Forget Me" flow calling `client.forget_space(...)` + clearing local SQLite data.
- **Graceful Degradation**: If Geniffy is unreachable or `GENIFFY_API_KEY` is unset, every Geniffy call logs cleanly (including `X-Request-ID`) and the SQLite khata ledger keeps working without interruption.

---

## Architecture Diagram

```mermaid
flowchart LR
    UI["Mobile-First React + Tailwind UI"] -->|"Signed HTTP-only Cookie"| API["FastAPI Backend"]

    subgraph Auth["Session & Isolation"]
        API -->|"Verify Cookie -> user_id"| Guard["get_current_user()"]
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

## Tech Stack

- **Backend**: Python 3.11+ (tested on Python 3.12), FastAPI, Uvicorn, `sqlite3` (WAL + foreign keys), `geniffy>=0.7.0`, `httpx`, `python-dotenv`, `pydantic`
- **Frontend**: React 18, Vite, Tailwind CSS, `lucide-react`
- **Auth**: PBKDF2-HMAC-SHA256 password hashing + HMAC-SHA256 signed HTTP-only session cookies (`digikhata_session`)
- **Memory**: Geniffy Python SDK (`Geniffy` module-level singleton + isolated `client.space(f"user_{user_id}")`)
- **LLM (Optional)**: OpenAI / Gemini / Anthropic via `httpx`, with a deterministic Hinglish/Hindi/Devanagari rule-based extractor & ledger-grounded responder fallback

---

## Setup

### 1. Configure `.env`

```bash
cp .env.example .env
```

Edit `.env` and set your keys:

```env
GENIFFY_API_KEY=gnf_live_your_key_here
SESSION_SECRET=replace-with-random-64-char-hex
LLM_PROVIDER=auto
OPENAI_API_KEY=
GEMINI_API_KEY=
ANTHROPIC_API_KEY=
DATABASE_PATH=./data/digikhata.db
FRONTEND_ORIGIN=http://localhost:5173
```

Generate a strong `SESSION_SECRET` with:
```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

### 2. Install & Run Backend

```bash
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r backend/requirements.txt
uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

### 3. Install & Run Frontend

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) (Vite proxies `/api/*` to `http://127.0.0.1:8000`).

---

## Demo Steps

Two synthetic demo shopkeepers are seeded automatically (8 fictional customers each, ~40 mixed English/Hindi/Hinglish sample messages total):

- **Shopkeeper 1**: `ramesh@kirana-demo.in` / `demo1234` (*Ramesh Kirana Store*, Geniffy space `user_1`)
- **Shopkeeper 2**: `sunita@provision-demo.in` / `demo1234` (*Sunita Provision & Daily Needs*, Geniffy space `user_2`)

Walkthrough:
1. **Login**: Sign in as **Ramesh Kirana Store** (`ramesh@kirana-demo.in`).
2. **Dashboard**: Inspect Total Udhaar, overdue badges (`16d overdue`), sorted "Who Owes What", and Today's Orders.
3. **Message Intake & Confirmation Loop**:
   - Open **Intake** and click **Load Sample Messages**.
   - Test `"Sharma ji: bhaiya 2 kg atta, 1 litre tel likha lena"` -> triggers **Confirm Card** (`missing_price`), enter prices, and click **Confirm & Save to Khata**.
   - Test `"Sharma ko 2 packet bread aur 1 litre doodh bhej dena"` -> triggers `ambiguous_customer` + `missing_price` chips (`R.K. Sharma` vs `Deepak Sharma`).
   - Test `"Rekha didi: 200 de diye"` -> extracts `payment` of ₹200 for Rekha Gupta.
4. **Customer Detail & Reminders**:
   - Click **R.K. Sharma** on the Dashboard to inspect itemized purchase history, immutable ledger timeline with running balances, **Record Payment**, **Add Adjustment**, and **Draft Reminder** (editable Hinglish draft + 1-tap **Copy Draft**).
5. **Grounded Assistant**:
   - Open **Ask AI** and ask `"Who hasn't paid in 2 weeks?"` or `"How much does Sharma ji owe?"`.
6. **Memory Controls & Space Isolation**:
   - Open **Memory** to view **"What do you remember?"** (`search()`, `context_full()`, `memories.list()`), click **Correct** on any memory (`mem.memories.correct(id, text)`), or test **Forget Me** (clears Geniffy space + local SQLite rows for that shopkeeper only, with **Restore Demo Data** available right after).
   - Switch to **Sunita Provision Store** (`sunita@provision-demo.in`) to verify complete SQLite and Geniffy space isolation (`user_2`).

---

## Where and How Geniffy Is Used

| Responsibility | SDK / Pattern | Exact File & Lines |
| --- | --- | --- |
| **Client Singleton** (`GENIFFY_API_KEY` env-only, 1 per process) | `Geniffy(api_key=settings.geniffy_api_key, ...)` | [`backend/app/services/geniffy_service.py#L27-L44`](backend/app/services/geniffy_service.py#L27-L44) |
| **Space Scoping** (session-only `user_id`, never body/query/headers) | `client.space(f"user_{uid}")` + `get_current_user` | [`backend/app/services/geniffy_service.py#L47-L60`](backend/app/services/geniffy_service.py#L47-L60), [`backend/app/auth.py#L119-L147`](backend/app/auth.py#L119-L147) |
| **Briefing & Recall** (`<memory>` injection + fallback) | `mem.briefing(cue=...)`, `mem.context_full(...)`, `mem.search(...)`, `mem.memories.list(...)` | [`backend/app/services/geniffy_service.py#L116-L255`](backend/app/services/geniffy_service.py#L116-L255), [`backend/app/services/assistant.py#L235-L275`](backend/app/services/assistant.py#L235-L275), [`backend/app/services/extractor.py#L715-L736`](backend/app/services/extractor.py#L715-L736), [`backend/app/routers/memory_router.py#L27-L81`](backend/app/routers/memory_router.py#L27-L81) |
| **Remember** (`memories.add` user-only + `sources.wait`) | `mem.memories.add(messages=[{"role": "user", "content": ...}])`, `mem.sources.wait(source.id)` | [`backend/app/services/geniffy_service.py#L258-L296`](backend/app/services/geniffy_service.py#L258-L296), [`backend/app/routers/intake_router.py#L122-L133`](backend/app/routers/intake_router.py#L122-L133), [`backend/app/services/assistant.py#L284-L292`](backend/app/services/assistant.py#L284-L292) |
| **Correct a Memory** | `mem.memories.correct(int(memory_id), corrected_text)` | [`backend/app/services/geniffy_service.py#L299-L313`](backend/app/services/geniffy_service.py#L299-L313), [`backend/app/routers/memory_router.py#L84-L98`](backend/app/routers/memory_router.py#L84-L98) |
| **Forget Space** (+ local SQLite cleanup) | `client.forget_space(space)` + `wipe_shopkeeper_ledger_data` | [`backend/app/services/geniffy_service.py#L316-L330`](backend/app/services/geniffy_service.py#L316-L330), [`backend/app/routers/memory_router.py#L101-L123`](backend/app/routers/memory_router.py#L101-L123) |
| **Error Handling & `X-Request-ID` Logging** | Catches `GeniffyError`, logs `exc.request_id`, keeps SQLite alive | [`backend/app/services/geniffy_service.py#L75-L113`](backend/app/services/geniffy_service.py#L75-L113) |

---

## Tests

Run the standalone test suite from the repository root:

```bash
python tests/test_memory.py
```

It runs 3 checks and prints `PASS`/`FAIL`:
1. **`test_geniffy_roundtrip_and_cleanup`**: Creates a temporary Geniffy space, adds a note, waits via `mem.sources.wait(source.id)`, asserts `mem.briefing(cue=...)` recalls it, and deletes the space in `try/finally` even on assertion failure (requires `GENIFFY_API_KEY` in `.env` or environment).
2. **`test_space_isolation_no_override`**: Authenticates as `user_1`, attempts space overrides via query string, JSON body, and `X-Geniffy-Space` header, and verifies only `user_1` is ever accessed while `user_2` remains untouched.
3. **`test_ledger_balance_computation`**: Verifies balances are calculated strictly from immutable `ledger_entries` across credit orders, partial payments, full payments, and debit/credit adjustments.

---

## Screenshots (Placeholders)

- `[Screenshot 1 Placeholder: Mobile Dashboard — Total Udhaar, Who Owes What, Overdue 14d+ Badges]`
- `[Screenshot 2 Placeholder: WhatsApp/SMS Message Intake & Missing-Price / Ambiguous-Customer Confirm Card]`
- `[Screenshot 3 Placeholder: Customer Detail Timeline, Ledger Adjustments & Polite Payment Reminder Draft]`
- `[Screenshot 4 Placeholder: Memory Page — Search/Context Summary, Correct a Memory & Forget Me Confirmation]`

---

## Limitations & Next Steps

1. **Production WhatsApp Intake**: Replace manual message paste with a **WhatsApp Business Cloud API** webhook (`POST /whatsapp`) verifying `X-Hub-Signature-256` and routing inbound messages straight into the shopkeeper's pending confirmation queue.
2. **Voice Notes (Hindi/Regional Languages)**: Kirana customers frequently send WhatsApp voice notes (`audio/ogg`). Next step: transcribe voice notes via Whisper / Gemini Audio into text before running the same extraction + confirmation loop.
3. **Catalog Price Memory & UPI Reconciliation**: Learn shop-specific item unit rates over time (always editable on the Confirm Card) and reconcile incoming UPI notification SMS/webhooks against open udhaar invoices.
