"""Message extraction engine for English, Hindi, and Hinglish WhatsApp/SMS messages.

Uses an optional LLM (OpenAI / Gemini / Anthropic) grounded with Geniffy <memory>
briefing and the shopkeeper's customer roster, with a rich deterministic Hinglish/Hindi
fallback parser when no LLM API key is configured.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Optional

import httpx

from ..config import settings
from ..db import get_db
from .geniffy_service import format_memory_prompt_block, recall_briefing

logger = logging.getLogger("digikhata.extractor")

DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
GUJARATI_DIGITS = str.maketrans("૦૧૨૩૪૫૬૭૮૯", "0123456789")

_DEVANAGARI_CONSONANTS = {
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n",
    "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
    "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
    "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh",
    "ष": "sh", "स": "s", "ह": "h", "ळ": "l",
    "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f",
}
_DEVANAGARI_VOWELS = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo",
    "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऋ": "ri",
}
_DEVANAGARI_MATRAS = {
    "ा": "a", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
    "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ृ": "ri",
    "ं": "n", "ँ": "n", "ः": "h",
}
_HALANT = "्"


def _transliterate_devanagari(text: str) -> str:
    """Best-effort transliteration of Devanagari names/words into Romanized Hinglish."""
    out: list[str] = []
    n = len(text)
    i = 0
    while i < n:
        ch = text[i]
        # Handle nukta combined character if present
        if i + 1 < n and text[i + 1] == "़" and (ch + "़") in _DEVANAGARI_CONSONANTS:
            cons = _DEVANAGARI_CONSONANTS[ch + "़"]
            i += 2
        elif ch in _DEVANAGARI_CONSONANTS:
            cons = _DEVANAGARI_CONSONANTS[ch]
            i += 1
        elif ch in _DEVANAGARI_VOWELS:
            out.append(_DEVANAGARI_VOWELS[ch])
            i += 1
            continue
        elif ch in _DEVANAGARI_MATRAS:
            out.append(_DEVANAGARI_MATRAS[ch])
            i += 1
            continue
        elif ch == _HALANT:
            i += 1
            continue
        else:
            out.append(ch)
            i += 1
            continue

        # Attach vowel/halant after consonant
        out.append(cons)
        if i < n and text[i] == _HALANT:
            i += 1
        elif i < n and text[i] in _DEVANAGARI_MATRAS:
            out.append(_DEVANAGARI_MATRAS[text[i]])
            i += 1
        else:
            # Inherent 'a' unless at end of word (typical Hindi schwa deletion)
            next_ch = text[i] if i < n else ""
            is_word_end = not next_ch or not (
                next_ch in _DEVANAGARI_CONSONANTS
                or next_ch in _DEVANAGARI_VOWELS
                or next_ch in _DEVANAGARI_MATRAS
                or next_ch == _HALANT
            )
            if not is_word_end:
                out.append("a")
    return "".join(out)


DEVANAGARI_WORD_MAP: list[tuple[str, str]] = [
    ("चाय पत्ती", "tea leaves"),
    ("चाय", "tea"),
    ("चहा", "tea"),
    ("चीनी", "sugar"),
    ("शक्कर", "sugar"),
    ("साखर", "sugar"),
    ("आटा", "atta"),
    ("कणिक", "atta"),
    ("गव्हाचे पीठ", "wheat flour"),
    ("चावल", "rice"),
    ("तांदूळ", "rice"),
    ("सरसों तेल", "mustard oil"),
    ("गोडं तेल", "cooking oil"),
    ("तेल", "oil"),
    ("घी", "ghee"),
    ("तूप", "ghee"),
    ("दूध", "milk"),
    ("नमक", "salt"),
    ("मीठ", "salt"),
    ("दाल", "dal"),
    ("डाळ", "dal"),
    ("पनीर", "paneer"),
    ("ब्रेड", "bread"),
    ("आलू", "potato"),
    ("बटाटा", "potato"),
    ("प्याज", "onion"),
    ("कांदा", "onion"),
    ("टमाटर", "tomato"),
    ("टोमॅटो", "tomato"),
    ("साबण", "soap"),
    ("किलो", "kg"),
    ("ग्राम", "g"),
    ("लीटर", "litre"),
    ("लिटर", "litre"),
    ("पैकेट", "packet"),
    ("पॅकेट", "packet"),
    ("पुडा", "packet"),
    ("बोतल", "bottle"),
    ("बाटली", "bottle"),
    ("रुपये", "rupees"),
    ("रुपए", "rupees"),
    ("खात्यावर लिहा", "udhaar likh lena"),
    ("खात्यात लिहा", "udhaar likh lena"),
    ("उधार लिहा", "udhaar likh lena"),
    ("लिहून ठेवा", "likh lena"),
    ("पाठवा", "bhej do"),
    ("उधार", "udhaar"),
    ("खाते में", "khate mein"),
    ("लिख लेना", "likh lena"),
    ("लिख दो", "likh do"),
    ("जमा करा", "jama"),
    ("जमा कर लेना", "jama"),
    ("जमा", "jama"),
    ("नकद", "cash"),
    ("रोख", "cash"),
    ("यूपीआई", "upi"),
    ("जीपे", "gpay"),
    ("दे दिए", "de diye"),
    ("दिले आहेत", "de diye"),
    ("दिले", "de diye"),
    ("दिए", "diye"),
    ("किती बाकी", "kitna baki"),
    ("हिशोब", "hisab"),
    ("भैया", "bhaiya"),
    ("दादा", "bhaiya"),
    ("भाई", "bhai"),
    ("भाऊ", "bhai"),
    ("दीदी", "didi"),
    ("ताई", "didi"),
    ("काका", "uncle"),
    ("मामा", "uncle"),
    ("जी", "ji"),
    ("इमरान", "imran"),
    ("आणि", "aur"),
    ("और", "aur"),
    ("एक", "ek"),
    ("दो", "do"),
    ("दोन", "do"),
    ("तीन", "teen"),
    ("चार", "char"),
    ("पांच", "paanch"),
    ("पाँच", "paanch"),
    ("पाच", "paanch"),
    ("छह", "chhe"),
    ("सहा", "chhe"),
    ("सात", "saat"),
    ("आठ", "aath"),
    ("नौ", "nau"),
    ("नऊ", "nau"),
    ("दस", "das"),
    ("दहा", "das"),
    ("आधा", "aadha"),
    ("अर्धा", "aadha"),
    ("अर्ध", "aadha"),
    ("डेढ़", "dedh"),
    ("दीड", "dedh"),
    ("ढाई", "dhai"),
    ("अडीच", "dhai"),
    ("सवा", "sawa"),
    ("सौ", "sau"),
    ("शंभर", "sau"),
]

_GUJARATI_CONSONANTS = {
    "ક": "k", "ખ": "kh", "ગ": "g", "ઘ": "gh", "ઙ": "n",
    "ચ": "ch", "છ": "chh", "જ": "j", "ઝ": "jh", "ઞ": "n",
    "ટ": "t", "ઠ": "th", "ડ": "d", "ઢ": "dh", "ણ": "n",
    "ત": "t", "થ": "th", "દ": "d", "ધ": "dh", "ન": "n",
    "પ": "p", "ફ": "ph", "બ": "b", "ભ": "bh", "મ": "m",
    "ય": "y", "ર": "r", "લ": "l", "વ": "v", "શ": "sh",
    "ષ": "sh", "સ": "s", "હ": "h", "ળ": "l",
}
_GUJARATI_VOWELS = {
    "અ": "a", "આ": "aa", "ઇ": "i", "ઈ": "ee", "ઉ": "u", "ઊ": "oo",
    "એ": "e", "ઐ": "ai", "ઓ": "o", "ઔ": "au", "ઋ": "ri",
}
_GUJARATI_MATRAS = {
    "ા": "a", "િ": "i", "ી": "ee", "ુ": "u", "ૂ": "oo",
    "ે": "e", "ૈ": "ai", "ો": "o", "ૌ": "au", "ૃ": "ri",
    "ં": "n", "ઃ": "h",
}
_GUJARATI_HALANT = "્"


def _transliterate_gujarati(text: str) -> str:
    """Best-effort transliteration of Gujarati script words into Romanized characters."""
    out: list[str] = []
    n = len(text)
    i = 0
    while i < n:
        ch = text[i]
        if ch in _GUJARATI_CONSONANTS:
            cons = _GUJARATI_CONSONANTS[ch]
            i += 1
        elif ch in _GUJARATI_VOWELS:
            out.append(_GUJARATI_VOWELS[ch])
            i += 1
            continue
        elif ch in _GUJARATI_MATRAS:
            out.append(_GUJARATI_MATRAS[ch])
            i += 1
            continue
        elif ch == _GUJARATI_HALANT:
            i += 1
            continue
        else:
            out.append(ch)
            i += 1
            continue

        out.append(cons)
        if i < n and text[i] == _GUJARATI_HALANT:
            i += 1
        elif i < n and text[i] in _GUJARATI_MATRAS:
            out.append(_GUJARATI_MATRAS[text[i]])
            i += 1
        else:
            next_ch = text[i] if i < n else ""
            is_word_end = not next_ch or not (
                next_ch in _GUJARATI_CONSONANTS
                or next_ch in _GUJARATI_VOWELS
                or next_ch in _GUJARATI_MATRAS
                or next_ch == _GUJARATI_HALANT
            )
            if not is_word_end:
                out.append("a")
    return "".join(out)


GUJARATI_WORD_MAP: list[tuple[str, str]] = [
    ("ઘઉંનો લોટ", "wheat flour"),
    ("ચોખા", "rice"),
    ("ખાંડ", "sugar"),
    ("ગોળ", "jaggery"),
    ("લોટ", "atta"),
    ("સીંગતેલ", "groundnut oil"),
    ("તેલ", "oil"),
    ("ઘી", "ghee"),
    ("દૂધ", "milk"),
    ("મીઠું", "salt"),
    ("દાળ", "dal"),
    ("ચા ની પત્તી", "tea leaves"),
    ("ચા", "tea"),
    ("બ્રેડ", "bread"),
    ("બટાકા", "potato"),
    ("ડુંગળી", "onion"),
    ("સાબુ", "soap"),
    ("કિલો", "kg"),
    ("ગ્રામ", "g"),
    ("લિટર", "litre"),
    ("લીટર", "litre"),
    ("પેકેટ", "packet"),
    ("બોટલ", "bottle"),
    ("રૂપિયા", "rupees"),
    ("ખાતામાં લખજો", "udhaar likh lena"),
    ("ખાતામાં લખો", "udhaar likh lena"),
    ("ઉધાર લખજો", "udhaar likh lena"),
    ("ઉધાર લખો", "udhaar likh lena"),
    ("મોકલજો", "bhej do"),
    ("ઉધાર", "udhaar"),
    ("જમા કરજો", "jama"),
    ("જમા કર્યા", "jama"),
    ("જમા", "jama"),
    ("રોકડા", "cash"),
    ("આપ્યા", "de diye"),
    ("મોકલ્યા", "bhej diye"),
    ("કેટલા બાકી", "kitna baki"),
    ("હિસાબ", "hisab"),
    ("ભાઈ", "bhai"),
    ("બહેન", "didi"),
    ("કાકા", "uncle"),
    ("જી", "ji"),
    ("અને", "aur"),
    ("એક", "ek"),
    ("બે", "do"),
    ("ત્રણ", "teen"),
    ("ચાર", "char"),
    ("પાંચ", "paanch"),
    ("છ", "chhe"),
    ("સાત", "saat"),
    ("આઠ", "aath"),
    ("નવ", "nau"),
    ("દસ", "das"),
    ("અડધો", "aadha"),
    ("અડધું", "aadha"),
    ("અડધી", "aadha"),
    ("દોઢ", "dedh"),
    ("અઢી", "dhai"),
    ("સવા", "sawa"),
    ("સો", "sau"),
]

HINDI_NUMBERS: dict[str, float] = {
    "ek": 1.0,
    "ik": 1.0,
    "one": 1.0,
    "do": 2.0,
    "don": 2.0,
    "be": 2.0,
    "two": 2.0,
    "teen": 3.0,
    "tin": 3.0,
    "tran": 3.0,
    "three": 3.0,
    "char": 4.0,
    "chaar": 4.0,
    "four": 4.0,
    "paanch": 5.0,
    "panch": 5.0,
    "pach": 5.0,
    "five": 5.0,
    "chhe": 6.0,
    "che": 6.0,
    "saha": 6.0,
    "chha": 6.0,
    "six": 6.0,
    "saat": 7.0,
    "sat": 7.0,
    "seven": 7.0,
    "aath": 8.0,
    "ath": 8.0,
    "eight": 8.0,
    "nau": 9.0,
    "nav": 9.0,
    "nine": 9.0,
    "das": 10.0,
    "daha": 10.0,
    "ten": 10.0,
    "gyarah": 11.0,
    "barah": 12.0,
    "bees": 20.0,
    "pachaas": 50.0,
    "pachas": 50.0,
    "sau": 100.0,
    "aadha": 0.5,
    "adha": 0.5,
    "ardha": 0.5,
    "ardho": 0.5,
    "half": 0.5,
    "paune": 0.75,
    "sawa": 1.25,
    "dedh": 1.5,
    "deed": 1.5,
    "dodh": 1.5,
    "dhai": 2.5,
    "adich": 2.5,
    "adhich": 2.5,
    "adhi": 2.5,
}

UNIT_ALIASES: dict[str, str] = {
    "kg": "kg",
    "kgs": "kg",
    "kilo": "kg",
    "kilos": "kg",
    "g": "g",
    "gm": "g",
    "gms": "g",
    "gram": "g",
    "grams": "g",
    "l": "litre",
    "lt": "litre",
    "ltr": "litre",
    "litre": "litre",
    "litres": "litre",
    "liter": "litre",
    "liters": "litre",
    "ml": "ml",
    "packet": "pcs",
    "packets": "pcs",
    "pkt": "pcs",
    "pkts": "pcs",
    "pack": "pcs",
    "packs": "pcs",
    "pcs": "pcs",
    "pc": "pcs",
    "piece": "pcs",
    "pieces": "pcs",
    "bottle": "pcs",
    "bottles": "pcs",
    "jar": "pcs",
    "jars": "pcs",
    "box": "pcs",
    "boxes": "pcs",
    "bar": "pcs",
    "bars": "pcs",
}

HONORIFIC_SUFFIXES = {"ji", "jee", "uncle", "aunty", "bhai", "didi", "tai", "dada", "kaka", "ben", "madam", "sahab", "sir"}

QUERY_PATTERNS = re.compile(
    r"\b(kitna\s+baki|kitna\s+baaki|kiti\s+baki|ketla\s+baki|baaki\s+hai|baki\s+hai|"
    r"baki\s+ahet|baki\s+che|kitna\s+hisab|hisab\s+batao|hisab|"
    r"balance|total\s+kitna|last\s+month|pichli\s+baar|kitna\s+liya|how\s+much\s+owe)\b",
    re.IGNORECASE,
)
CREDIT_PATTERNS = re.compile(
    r"\b(likha?\s*lena|likh\s*lena|likh\s*do|likh\s*lo|likhna|liha|lihun\s+theva|lakhjo|lakho|"
    r"udhaar|udhar|khate\s+mein|khatyat|khatavar|khatama|"
    r"khata|baki\s+likh|baaki\s+likh|baki\s+khate|on\s+credit|on\s+account|sham\s+ko\s+pay|baad\s+mein)\b",
    re.IGNORECASE,
)
PAYMENT_PATTERNS = re.compile(
    r"\b(de\s+diye|de\s+diya|dile|aapya|bhej\s+diye|bhej\s+diya|jama|upi|gpay|phonepe|paytm|"
    r"cash\s+diya|cash\s+le\s+lo|abhi\s+le\s+lo|paid|payment|hisab\s+clear|kar\s+diya)\b",
    re.IGNORECASE,
)


def _normalize_text(text: str) -> str:
    out = text.translate(DEVANAGARI_DIGITS).translate(GUJARATI_DIGITS)
    for src, dst in sorted(DEVANAGARI_WORD_MAP, key=lambda p: len(p[0]), reverse=True):
        out = re.sub(rf"(?<![\u0900-\u097F]){re.escape(src)}(?![\u0900-\u097F])", f" {dst} ", out)
    for src, dst in sorted(GUJARATI_WORD_MAP, key=lambda p: len(p[0]), reverse=True):
        out = re.sub(rf"(?<![\u0A80-\u0AFF]){re.escape(src)}(?![\u0A80-\u0AFF])", f" {dst} ", out)
    out = _transliterate_devanagari(out)
    out = _transliterate_gujarati(out)
    out = re.sub(r"\s+", " ", out).strip()
    return out


def _load_shopkeeper_customers(shopkeeper_id: int) -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, name, aliases_json, phone_masked, notes FROM customers WHERE shopkeeper_id = ?",
            (shopkeeper_id,),
        ).fetchall()
    customers = []
    for r in rows:
        try:
            aliases = json.loads(r["aliases_json"] or "[]")
        except json.JSONDecodeError:
            aliases = []
        customers.append(
            {
                "id": int(r["id"]),
                "name": str(r["name"]),
                "aliases": [str(a) for a in aliases],
                "phone_masked": str(r["phone_masked"] or ""),
                "notes": str(r["notes"] or ""),
            }
        )
    return customers


def match_customer_candidates(
    raw_text: str,
    extracted_name: Optional[str],
    customers: list[dict[str, Any]],
) -> tuple[Optional[int], Optional[str], list[dict[str, Any]], bool]:
    """Match a customer name or message prefix against the shopkeeper's roster.

    Returns (matched_id, matched_name, candidate_list, is_ambiguous).
    """
    norm_raw = _normalize_text(raw_text).lower()
    prefix_hint = None
    if ":" in raw_text:
        head = raw_text.split(":", 1)[0].strip()
        if 1 < len(head) <= 45:
            prefix_hint = head

    search_terms = []
    for raw_t in [extracted_name, prefix_hint]:
        if raw_t and raw_t.strip():
            search_terms.append(raw_t.strip())
            norm_t = _normalize_text(raw_t)
            if norm_t and norm_t.lower() != raw_t.strip().lower():
                search_terms.append(norm_t)

    # Exact full-name or exact alias match first
    exact_matches: list[dict[str, Any]] = []
    for c in customers:
        names = [c["name"], *c["aliases"]]
        for term in search_terms:
            t_low = term.strip().lower()
            if any(t_low == n.lower() for n in names):
                if c not in exact_matches:
                    exact_matches.append(c)

    if len(exact_matches) == 1:
        c = exact_matches[0]
        return c["id"], c["name"], [{"id": c["id"], "name": c["name"]}], False
    if len(exact_matches) > 1:
        return None, extracted_name or prefix_hint, [{"id": c["id"], "name": c["name"]} for c in exact_matches], True

    # Token / surname overlap match (handles "Sharma ko ..." matching R.K. Sharma + Deepak Sharma)
    tokens_to_check: list[str] = []
    for term in search_terms:
        for tok in re.findall(r"[a-zA-Z]+", term.lower()):
            if tok not in HONORIFIC_SUFFIXES and len(tok) >= 3:
                tokens_to_check.append(tok)

    if not tokens_to_check:
        # Also scan raw text for any known customer name or alias
        for c in customers:
            for alias in [c["name"], *c["aliases"]]:
                al = alias.lower()
                if re.search(rf"\b{re.escape(al)}\b", norm_raw):
                    if c not in exact_matches:
                        exact_matches.append(c)
        if len(exact_matches) == 1:
            c = exact_matches[0]
            return c["id"], c["name"], [{"id": c["id"], "name": c["name"]}], False
        if len(exact_matches) > 1:
            return None, None, [{"id": c["id"], "name": c["name"]} for c in exact_matches], True

        for tok in re.findall(r"[a-zA-Z]+", norm_raw):
            if tok not in HONORIFIC_SUFFIXES and len(tok) >= 4:
                for c in customers:
                    c_tokens = set(re.findall(r"[a-zA-Z]+", (c["name"] + " " + " ".join(c["aliases"])).lower()))
                    if tok in c_tokens:
                        tokens_to_check.append(tok)
                        break

    partial_matches: list[dict[str, Any]] = []
    for c in customers:
        haystack = " ".join([c["name"], *c["aliases"]]).lower()
        c_tokens = set(re.findall(r"[a-zA-Z]+", haystack))
        if any(tok in c_tokens for tok in tokens_to_check):
            partial_matches.append(c)

    if len(partial_matches) == 1:
        c = partial_matches[0]
        return c["id"], c["name"], [{"id": c["id"], "name": c["name"]}], False
    if len(partial_matches) > 1:
        return (
            None,
            extracted_name or prefix_hint or (tokens_to_check[0].title() if tokens_to_check else None),
            [{"id": c["id"], "name": c["name"]} for c in partial_matches],
            True,
        )

    return None, extracted_name or prefix_hint, [], False


def _replace_number_words(segment: str) -> str:
    # Protect Hindi verb phrases ending in 'do' ("bhej do", "de do", "likh do", "bhejwa do")
    protected = re.sub(
        r"\b(bhej|bhejwa|de|likh|kar|bata|sun|rakh)\s+do\b",
        r"\1 __VERB_DO__",
        segment,
        flags=re.IGNORECASE,
    )
    tokens = protected.split()
    out: list[str] = []
    i = 0
    while i < len(tokens):
        low = re.sub(r"[^\w.]", "", tokens[i].lower())
        if low in HINDI_NUMBERS:
            val = HINDI_NUMBERS[low]
            # Handle compound e.g. "do sau" -> 200
            if i + 1 < len(tokens) and tokens[i + 1].lower() == "sau" and val < 10:
                val = val * 100
                i += 1
            out.append(str(int(val) if val.is_integer() else val))
        else:
            out.append(tokens[i])
        i += 1
    return " ".join(out).replace("__VERB_DO__", "do")


def _clean_item_name(raw_name: str) -> str:
    noise_words = {
        "bhaiya", "didi", "dada", "tai", "kaka", "ben", "please", "send", "bhej", "do", "dena", "bhejwa",
        "pathva", "mokaljo", "likh", "likha", "lena", "lo", "likhna", "liha", "lakhjo", "lakho",
        "khate", "mein", "khatyat", "khatama", "udhaar", "udhar",
        "on", "credit", "account", "paid", "cash", "upi", "gpay", "via", "abhi",
        "le", "baki", "baaki", "jaldi", "aur", "ani", "ane", "and", "ke", "liye", "sham", "ki",
        "party", "de", "ko", "ne", "ka", "hua", "at", "rupees", "rs", "ahet", "che",
    }
    words = re.findall(r"[A-Za-z0-9\-/]+", raw_name)
    kept = [w for w in words if w.lower() not in noise_words]
    return " ".join(kept).strip().title()


def _fallback_extract(raw_text: str, customers: list[dict[str, Any]]) -> dict[str, Any]:
    """Deterministic multilingual (English/Hindi/Hinglish) parser."""
    customer_hint: Optional[str] = None
    body = raw_text.strip()
    if ":" in body:
        maybe_name, rest = body.split(":", 1)
        if 1 < len(maybe_name.strip()) <= 45:
            customer_hint = maybe_name.strip()
            body = rest.strip()

    norm_body = _normalize_text(body)
    norm_body = _replace_number_words(norm_body)

    # Check if query first
    if QUERY_PATTERNS.search(norm_body) and not re.search(
        r"\b(kg|litre|liter|pcs|packet|pack|bottle|jar|de\s+diye|upi|gpay|paytm|cash)\b",
        norm_body,
        re.IGNORECASE,
    ):
        matched_id, matched_name, candidates, is_ambiguous = match_customer_candidates(
            raw_text, customer_hint, customers
        )
        reasons = []
        if is_ambiguous:
            reasons.append("ambiguous_customer")
        elif matched_id is None:
            reasons.append("unknown_customer")
        return {
            "customer_name": matched_name,
            "matched_customer_id": matched_id,
            "candidate_customers": candidates,
            "type": "query",
            "credit_or_paid": "n/a",
            "items": [],
            "payment_amount": None,
            "confidence": 0.88 if matched_id else 0.62,
            "needs_confirmation": bool(reasons),
            "confirmation_reasons": reasons,
            "notes": "Customer ledger or purchase history question.",
        }

    # Try extracting items using qty + unit + item (+ optional price)
    unit_pattern = "|".join(sorted(UNIT_ALIASES.keys(), key=len, reverse=True))
    item_regex = re.compile(
        rf"(?P<qty>\d+(?:\.\d+)?)\s*(?P<unit>{unit_pattern})\s+(?P<rest>[^,;\n]+)",
        re.IGNORECASE,
    )

    # Also catch "2 soap bar 80" (qty + item + container-unit) when standard qty + unit misses
    unitless_bar_regex = re.compile(
        r"(?P<qty>\d+(?:\.\d+)?)\s+(?P<item>[A-Za-z]+)\s+(?P<unit>bar|bars|soap|pack|box)\b(?P<rest>[^,;\n]*)",
        re.IGNORECASE,
    )

    # Also catch combined e.g. "500g poha" or "500gm kaju"
    compact_body = re.sub(r"(\d+(?:\.\d+)?)(kg|gm|g|ml|l)\b", r"\1 \2", norm_body, flags=re.IGNORECASE)
    chunks = re.split(r",|;|\band\b|\baur\b|\bani\b|\bane\b", compact_body, flags=re.IGNORECASE)

    items: list[dict[str, Any]] = []
    for chunk in chunks:
        chunk = chunk.strip()
        if not chunk:
            continue
        m = item_regex.search(chunk)
        if m:
            qty = float(m.group("qty"))
            raw_unit = m.group("unit").lower()
            unit = UNIT_ALIASES.get(raw_unit, raw_unit)
            rest = m.group("rest").strip()
        else:
            m2 = unitless_bar_regex.search(chunk)
            if not m2:
                continue
            qty = float(m2.group("qty"))
            unit = "pcs"
            rest = f"{m2.group('item')} {m2.group('unit')} {m2.group('rest')}".strip()

        # Check explicit unit rate ("at 130/kg" or "@ 130") or line total ("atta 190")
        unit_price: Optional[float] = None
        line_total: Optional[float] = None

        rate_match = re.search(r"(?:at|@)\s*(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*(?:/\w+)?", rest, re.IGNORECASE)
        if rate_match:
            unit_price = round(float(rate_match.group(1)), 2)
            line_total = round(qty * unit_price, 2)
            rest = rest[: rate_match.start()].strip()
        else:
            # Look for trailing price number, while avoiding picking up partial-payment clauses
            before_clause = re.split(
                r"\b(ka\s+hua|likh|likha|udhaar|udhar|khate|paid|cash|upi|gpay|paytm|abhi|baki|baaki|on\s+account|on\s+credit|bhejwa|bhej\s+do|de\s+do|jaldi)\b",
                rest,
                maxsplit=1,
                flags=re.IGNORECASE,
            )[0].strip()
            num_match = re.search(r"(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*$", before_clause)
            if num_match:
                val = round(float(num_match.group(1)), 2)
                line_total = val
                unit_price = round(val / qty, 2) if qty > 0 else val
                rest = before_clause[: num_match.start()].strip()
            else:
                rest = before_clause

        item_name = _clean_item_name(rest)
        if item_name:
            items.append(
                {
                    "name": item_name,
                    "qty": qty,
                    "unit": unit,
                    "unit_price": unit_price,
                    "line_total": line_total,
                }
            )

    # Check payment mentions
    has_payment_cue = bool(PAYMENT_PATTERNS.search(norm_body))
    has_credit_cue = bool(CREDIT_PATTERNS.search(norm_body))

    payment_amount: Optional[float] = None
    if has_payment_cue:
        pay_num = (
            re.search(
                r"(?:paid(?:\s+cash)?|cash\s+diya|upi|gpay|paytm|phonepe)\s*(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)",
                norm_body,
                re.IGNORECASE,
            )
            or re.search(
                r"(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*(?:rupees|rs|abhi\s+le\s+lo|cash\s+le\s+lo|cash\s+diya|"
                r"de\s+diye|de\s+diya|bhej\s+diye|bhej\s+diya|upi|gpay|phonepe|paytm|jama|kar\s+diya|via\s+upi)",
                norm_body,
                re.IGNORECASE,
            )
            or re.search(r"(\d+(?:\.\d+)?)\s*(?:paid)\b", norm_body, re.IGNORECASE)
        )
        if pay_num:
            payment_amount = round(float(pay_num.group(1)), 2)
        elif not items:
            first_num = re.search(r"\b(\d+(?:\.\d+)?)\b", norm_body)
            if first_num:
                payment_amount = round(float(first_num.group(1)), 2)

    # Also detect "ka hua, 150 abhi le lo"
    total_stated_match = re.search(r"(\d+(?:\.\d+)?)\s*ka\s+hua", norm_body, re.IGNORECASE)
    if total_stated_match and len(items) == 1 and items[0]["line_total"] is None:
        stated_total = round(float(total_stated_match.group(1)), 2)
        items[0]["line_total"] = stated_total
        items[0]["unit_price"] = round(stated_total / items[0]["qty"], 2)

    matched_id, matched_name, candidates, is_ambiguous = match_customer_candidates(
        raw_text, customer_hint, customers
    )

    if items:
        msg_type = "order"
        if has_payment_cue and has_credit_cue:
            credit_or_paid = "partial"
        elif has_payment_cue and not has_credit_cue:
            credit_or_paid = "paid"
        else:
            credit_or_paid = "credit"
    elif has_payment_cue and payment_amount is not None:
        msg_type = "payment"
        credit_or_paid = "paid"
    elif QUERY_PATTERNS.search(norm_body):
        msg_type = "query"
        credit_or_paid = "n/a"
    else:
        msg_type = "order"
        credit_or_paid = "credit"

    reasons: list[str] = []
    if is_ambiguous:
        reasons.append("ambiguous_customer")
    elif matched_id is None and msg_type != "query":
        reasons.append("unknown_customer")

    if msg_type == "order":
        if not items:
            reasons.append("low_confidence")
        elif any(it["unit_price"] is None and it["line_total"] is None for it in items):
            reasons.append("missing_price")
    elif msg_type == "payment" and (payment_amount is None or payment_amount <= 0):
        reasons.append("low_confidence")

    confidence = 0.92
    if "low_confidence" in reasons:
        confidence = 0.45
    elif "ambiguous_customer" in reasons or "unknown_customer" in reasons:
        confidence = 0.62
    elif "missing_price" in reasons:
        confidence = 0.72

    return {
        "customer_name": matched_name,
        "matched_customer_id": matched_id,
        "candidate_customers": candidates,
        "type": msg_type,
        "credit_or_paid": credit_or_paid,
        "items": items,
        "payment_amount": payment_amount,
        "confidence": confidence,
        "needs_confirmation": len(reasons) > 0 or confidence < 0.78,
        "confirmation_reasons": reasons,
        "notes": "Parsed from Hinglish/Hindi/English retail syntax.",
    }


def _select_llm_provider() -> Optional[str]:
    pref = settings.llm_provider
    if pref == "fallback":
        return None
    if pref in ("openai", "gemini", "anthropic"):
        key_map = {
            "openai": settings.openai_api_key,
            "gemini": settings.gemini_api_key,
            "anthropic": settings.anthropic_api_key,
        }
        return pref if key_map[pref] else None
    if settings.openai_api_key:
        return "openai"
    if settings.gemini_api_key:
        return "gemini"
    if settings.anthropic_api_key:
        return "anthropic"
    return None


def _call_llm_json(system_prompt: str, user_prompt: str) -> Optional[dict[str, Any]]:
    provider = _select_llm_provider()
    if provider is None:
        return None

    try:
        with httpx.Client(timeout=20.0) as http:
            if provider == "openai":
                model = settings.llm_model or "gpt-4o-mini"
                resp = http.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    json={
                        "model": model,
                        "response_format": {"type": "json_object"},
                        "temperature": 0.1,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_prompt},
                        ],
                    },
                )
                resp.raise_for_status()
                raw = resp.json()["choices"][0]["message"]["content"]
            elif provider == "anthropic":
                model = settings.llm_model or "claude-3-5-haiku-latest"
                resp = http.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": settings.anthropic_api_key,
                        "anthropic-version": "2023-06-01",
                    },
                    json={
                        "model": model,
                        "max_tokens": 800,
                        "temperature": 0.1,
                        "system": system_prompt,
                        "messages": [{"role": "user", "content": user_prompt}],
                    },
                )
                resp.raise_for_status()
                blocks = resp.json().get("content", [])
                raw = "".join(b.get("text", "") for b in blocks if b.get("type") == "text")
            else:  # gemini
                model = settings.llm_model or "gemini-flash-lite-latest"
                resp = http.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                    headers={"x-goog-api-key": settings.gemini_api_key},
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                        "generationConfig": {
                            "temperature": 0.1,
                            "responseMimeType": "application/json",
                        },
                    },
                )
                resp.raise_for_status()
                raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]

        # Extract JSON block safely
        cleaned = raw.strip()
        if cleaned.startswith("```"):
            cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.DOTALL)
        return json.loads(cleaned)
    except Exception as exc:
        logger.warning("LLM extraction failed (%s); falling back to rule parser.", type(exc).__name__)
        return None


def extract_message(shopkeeper_id: int, raw_text: str) -> tuple[dict[str, Any], Optional[str]]:
    """Extract structured transaction JSON from a WhatsApp/SMS message.

    Follows RECALL -> RESPOND: calls mem.briefing(cue=raw_text) before extraction
    to help resolve customer aliases and habits without ever guessing prices.
    Returns (extraction_dict, memory_warning_or_none).
    """
    customers = _load_shopkeeper_customers(shopkeeper_id)
    briefing_res = recall_briefing(shopkeeper_id, raw_text)
    memory_block = format_memory_prompt_block(str(briefing_res.data or ""))
    memory_warning = briefing_res.error if not briefing_res.ok else None

    roster_lines = [
        f"- id={c['id']} name='{c['name']}' aliases={c['aliases']}" for c in customers
    ]
    system_prompt = (
        "You are an extraction assistant for an Indian neighbourhood kirana shopkeeper.\n"
        "Convert incoming English, Hindi (Devanagari/Hinglish), Marathi (मराठी/Roman Marathi), "
        "or Gujarati (ગુજરાતી/Gujlish) WhatsApp or SMS messages into strict JSON.\n"
        "Handle regional number words (ek=1, do/don/be=2, teen/tran=3, paanch/pach=5, aadha/ardha=0.5, "
        "dedh/dodh=1.5, dhai/adich=2.5, sawa=1.25).\n"
        "NEVER guess item prices: if price is not stated in the message, set unit_price and line_total to null.\n\n"
        f"{memory_block}\n\n"
        "Known customers:\n" + "\n".join(roster_lines) + "\n\n"
        "Return JSON with exact keys:\n"
        "{\n"
        '  "customer_name": string or null,\n'
        '  "type": "order" | "payment" | "query",\n'
        '  "credit_or_paid": "credit" | "paid" | "partial" | "n/a",\n'
        '  "items": [{"name": string, "qty": number, "unit": string, "unit_price": number|null, "line_total": number|null}],\n'
        '  "payment_amount": number or null,\n'
        '  "confidence": number (0.0 to 1.0),\n'
        '  "notes": string\n'
        "}"
    )

    llm_data = _call_llm_json(system_prompt, raw_text)
    if llm_data is None:
        parsed = _fallback_extract(raw_text, customers)
        parsed["extractor_mode"] = "hinglish-rules"
        parsed["raw_text"] = raw_text
        return parsed, memory_warning

    # Normalize & validate LLM response deterministically
    msg_type = llm_data.get("type") if llm_data.get("type") in ("order", "payment", "query") else "order"
    credit_or_paid = (
        llm_data.get("credit_or_paid")
        if llm_data.get("credit_or_paid") in ("credit", "paid", "partial", "n/a")
        else ("n/a" if msg_type == "query" else "credit")
    )
    items_out: list[dict[str, Any]] = []
    for raw_it in llm_data.get("items") or []:
        try:
            qty = float(raw_it.get("qty") or 1)
            if qty <= 0:
                continue
            up = float(raw_it["unit_price"]) if raw_it.get("unit_price") is not None else None
            lt = float(raw_it["line_total"]) if raw_it.get("line_total") is not None else None
            if up is not None and lt is None:
                lt = round(qty * up, 2)
            elif lt is not None and up is None:
                up = round(lt / qty, 2)
            items_out.append(
                {
                    "name": str(raw_it.get("name") or "Item").strip(),
                    "qty": qty,
                    "unit": str(raw_it.get("unit") or "pcs").strip(),
                    "unit_price": up,
                    "line_total": lt,
                }
            )
        except (TypeError, ValueError):
            continue

    pay_amt = None
    if llm_data.get("payment_amount") is not None:
        try:
            pay_amt = round(float(llm_data["payment_amount"]), 2)
        except (TypeError, ValueError):
            pay_amt = None

    try:
        conf = max(0.0, min(1.0, float(llm_data.get("confidence", 0.75))))
    except (TypeError, ValueError):
        conf = 0.75

    matched_id, matched_name, candidates, is_ambiguous = match_customer_candidates(
        raw_text, llm_data.get("customer_name"), customers
    )

    reasons: list[str] = []
    if is_ambiguous:
        reasons.append("ambiguous_customer")
    elif matched_id is None and msg_type != "query":
        reasons.append("unknown_customer")
    if msg_type == "order":
        if not items_out:
            reasons.append("low_confidence")
        elif any(it["unit_price"] is None and it["line_total"] is None for it in items_out):
            reasons.append("missing_price")
    if conf < 0.78 and "low_confidence" not in reasons:
        reasons.append("low_confidence")

    return {
        "raw_text": raw_text,
        "customer_name": matched_name,
        "matched_customer_id": matched_id,
        "candidate_customers": candidates,
        "type": msg_type,
        "credit_or_paid": credit_or_paid,
        "items": items_out,
        "payment_amount": pay_amt,
        "confidence": conf,
        "needs_confirmation": len(reasons) > 0,
        "confirmation_reasons": reasons,
        "notes": str(llm_data.get("notes") or ""),
        "extractor_mode": f"llm:{_select_llm_provider()}",
    }, memory_warning
