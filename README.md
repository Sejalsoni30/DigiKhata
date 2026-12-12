[![Buildathon 2026 by Studio1 README banner](https://www.buildathon.studio1hq.com/brand-kit/readme-banner.jpg)](https://www.buildathon.studio1hq.com)

# DigiKhata — Digital Khata for Neighbourhood Retail (PS-02)

![Track: Path 1 (Product)](https://img.shields.io/badge/Track-Path%201%20%7C%20Product-blue)
![PS-02](https://img.shields.io/badge/Problem-PS--02%20Digital%20Khata-success)
![Memory: Geniffy](https://img.shields.io/badge/Memory-Geniffy-purple)
![Deadline: 19 Dec 2026](https://img.shields.io/badge/Buildathon%202026-Studio1-orange)

A mobile-first digital khata and AI memory assistant for neighbourhood kirana and retail shopkeepers. Shopkeepers paste or receive WhatsApp/SMS-style messages in **English, Hindi, or Hinglish**, review ambiguous or unpriced entries via a confirmation loop, track immutable udhaar (credit) balances in **SQLite**, and rely on **Geniffy** for isolated, persistent long-term shopkeeper memory across sessions.

> **Buildathon Note:** Built during the **12–19 Dec 2026** online build period for **Buildathon 2026 by Studio1** (no pre-existing DigiKhata codebase; open-source libraries and synthetic demo fixtures only). Connected to Geniffy over MCP during development (screenshot/clip saved in `docs/`).

---

## Demo

- **3-Minute Save-and-Return Walkthrough**: `[Add 3-minute demo video link showing Save -> Return -> Retrieve -> Continue]`
- **Live / Local Demo**: `[Add live deployment URL or local run link]`
- **Slides**: `docs/slides.pdf`

---

## The Problem

Neighbourhood kirana and retail stores run on informal WhatsApp/SMS messages like:
- *"Sharma ji: bhaiya 2 kg atta, 1 litre tel likha lena"*
- *"Rekha didi: 200 de diye"*
- *"पाँच किलो चावल और आधा लीटर घी खाते में लिख दो"*

Paper notebooks and ad-hoc chat threads break down quickly:
1. **Unstructured multilingual orders**: Mixed Hinglish, Devanagari, Hindi number words (`aadha`, `dedh`, `dhai`, `paanch`), and missing item prices cause silent ledger errors if guessed automatically.
2. **Name & habit loss across shifts/sessions**: Remembering that *"Sharma uncle"* refers to *R.K. Sharma* (not *Deepak Sharma*), or that *Meena didi* prefers Sunday WhatsApp bills, normally vanishes between sessions.
3. **Money drift**: Storing balances inside LLM memory leads to hallucinations; balances must remain deterministic and auditable.

---

## What We Built

**DigiKhata** pairs an **immutable SQLite double-entry-style ledger** (source of truth for all rupee figures) with **Geniffy per-shopkeeper isolated spaces** (`client.space(f"user_{user_id}")`) for long-term conversational context:

- **Multilingual Message Intake & Confirmation Loop**: Extracts customer, items, quantities, units, stated prices, order/payment/query intent, credit vs. paid mode, and confidence. Whenever confidence is low, the customer is ambiguous, or a price is missing, a **Confirm Card** prompts the shopkeeper instead of guessing. Only confirmed transactions touch SQLite.
- **Immutable Ledger Math**: `balances = SUM(debits) - SUM(credits)` over `ledger_entries`. Corrections append new adjustment entries (`adjustment_debit` / `adjustment_credit`) rather than overwriting history.
- **Recall -> Respond -> Remember Assistant**: Grounded in live `<ledger_truth>` from SQLite and `<memory>` from `mem.briefing(cue=...)` + `mem.context_full()` / `mem.search()`. Only user messages are stored via `mem.memories.add(...)`; assistant replies are never saved as facts.
- **Privacy & Memory Controls**: Per-shopkeeper space isolation (`user_{id}` derived strictly from a signed HTTP-only session cookie), masked phone numbers, "What do you remember?", `mem.memories.correct(memory_id, text)`, and a "Forget Me" flow calling `client.forget_space(...)` + clearing local SQLite data.
- **Graceful Degradation**: If Geniffy is unreachable or `GENIFFY_API_KEY` is unset, every Geniffy call logs cleanly (including `X-Request-ID`) and the SQLite khata ledger keeps working without interruption.

---

## How Geniffy Is Used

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

## Impact

- **Faster Kirana Ledger Entry**: Reduces manual typing and mental guesswork when logging informal order/payment messages across English, Hindi, and Hinglish.
- **Zero Financial Hallucinations**: Separates exact rupee math in SQLite from conversational preferences and relationship notes in Geniffy.
- **Shopkeeper Trust & Control**: Gives users visibility into recalled memories, ability to correct wrong notes, and one-click "Forget Me" erasure—using synthetic data only.

---

## How It Works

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