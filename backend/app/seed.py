"""Synthetic demo data seeding for 2 isolated shopkeepers, 16 customers, and ~40 messages."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any

from .auth import hash_password
from .db import get_db

DEMO_SHOPKEEPERS: list[dict[str, Any]] = [
    {
        "email": "ramesh@kirana-demo.in",
        "name": "Ramesh Verma",
        "shop_name": "Ramesh Kirana Store",
        "password": "demo1234",
        "customers": [
            {
                "name": "R.K. Sharma",
                "aliases": ["Sharma ji", "Sharma uncle", "Rameshwar Sharma"],
                "phone_masked": "+91 90••••1101",
                "notes": "Prefers Ashirvaad 5kg pack; usually settles monthly.",
                "orders": [
                    {
                        "days_ago": 18,
                        "order_type": "credit_order",
                        "raw_message": "bhaiya 5 kg atta, 2 litre sarso tel khate mein likh lena",
                        "items": [
                            ("Ashirvaad Atta", 5, "kg", 48.0),
                            ("Sarso Tel", 2, "litre", 165.0),
                        ],
                        "paid_amount": 0.0,
                    },
                    {
                        "days_ago": 16,
                        "order_type": "credit_order",
                        "raw_message": "Sharma uncle sent beta for 2 kg chawal and 1 packet chai",
                        "items": [
                            ("Basmati Rice", 2, "kg", 95.0),
                            ("Tea Pack", 1, "pcs", 140.0),
                        ],
                        "paid_amount": 0.0,
                    },
                ],
            },
            {
                "name": "Deepak Sharma",
                "aliases": ["Deepak Sharma", "Sharma bhai"],
                "phone_masked": "+91 90••••1102",
                "notes": "Lives near Mandir Lane; pays via UPI.",
                "orders": [
                    {
                        "days_ago": 4,
                        "order_type": "credit_order",
                        "raw_message": "bhaiya 2 kg sugar and 1 litre milk bhej do, sham ko pay karunga",
                        "items": [
                            ("Sugar", 2, "kg", 46.0),
                            ("Toned Milk", 1, "litre", 58.0),
                        ],
                        "paid_amount": 0.0,
                    },
                    {
                        "days_ago": 2,
                        "order_type": "payment",
                        "raw_message": "100 UPI kar diya hai",
                        "items": [],
                        "paid_amount": 100.0,
                    },
                ],
            },
            {
                "name": "Rekha Gupta",
                "aliases": ["Rekha ji", "Rekha didi", "Gupta aunty"],
                "phone_masked": "+91 90••••1103",
                "notes": "Buys organic dal and desi ghee regularly.",
                "orders": [
                    {
                        "days_ago": 25,
                        "order_type": "credit_order",
                        "raw_message": "1 kg desi ghee aur 2 kg toor dal likh lena",
                        "items": [
                            ("Desi Ghee", 1, "kg", 620.0),
                            ("Toor Dal", 2, "kg", 155.0),
                        ],
                        "paid_amount": 300.0,
                    },
                    {
                        "days_ago": 0,
                        "order_type": "credit_order",
                        "raw_message": "bhaiya 1 kg moong dal aur 500g poha de do",
                        "items": [
                            ("Moong Dal", 1, "kg", 130.0),
                            ("Poha", 0.5, "kg", 60.0),
                        ],
                        "paid_amount": 0.0,
                    },
                ],
            },
            {
                "name": "Meena Nair",
                "aliases": ["Meena didi", "Nair madam"],
                "phone_masked": "+91 90••••1104",
                "notes": "Prefers WhatsApp invoice summary on Sundays.",
                "orders": [
                    {
                        "days_ago": 19,
                        "order_type": "credit_order",
                        "raw_message": "Send 5 kg rice, 2 kg besan, 1 kg salt on credit",
                        "items": [
                            ("Sona Masoori Rice", 5, "kg", 64.0),
                            ("Besan", 2, "kg", 92.0),
                            ("Tata Salt", 1, "kg", 28.0),
                        ],
                        "paid_amount": 0.0,
                    }
                ],
            },
            {
                "name": "Suresh Yadav",
                "aliases": ["Suresh bhai", "Yadav ji"],
                "phone_masked": "+91 90••••1105",
                "notes": "Tea stall owner nearby; daily milk and bread.",
                "orders": [
                    {
                        "days_ago": 3,
                        "order_type": "credit_order",
                        "raw_message": "6 litre doodh aur 4 packet bread khate mein",
                        "items": [
                            ("Full Cream Milk", 6, "litre", 66.0),
                            ("Bread Loaf", 4, "pcs", 45.0),
                        ],
                        "paid_amount": 250.0,
                    },
                    {
                        "days_ago": 0,
                        "order_type": "paid_order",
                        "raw_message": "2 packet biscuit aur 1 kg cheeni cash diya 120",
                        "items": [
                            ("Marie Biscuit", 2, "pcs", 35.0),
                            ("Sugar", 1, "kg", 50.0),
                        ],
                        "paid_amount": 120.0,
                    },
                ],
            },
            {
                "name": "Farhan Khan",
                "aliases": ["Farhan bhai", "Khan sahab"],
                "phone_masked": "+91 90••••1106",
                "notes": "Usually pays immediately via Google Pay.",
                "orders": [
                    {
                        "days_ago": 6,
                        "order_type": "paid_order",
                        "raw_message": "2 kg maida, 1 litre oil - paid 280 via GPay",
                        "items": [
                            ("Maida", 2, "kg", 45.0),
                            ("Refined Oil", 1, "litre", 190.0),
                        ],
                        "paid_amount": 280.0,
                    }
                ],
            },
            {
                "name": "Ananya Joshi",
                "aliases": ["Ananya ji", "Joshi madam"],
                "phone_masked": "+91 90••••1107",
                "notes": "Prefers low-sodium snacks and oats.",
                "orders": [
                    {
                        "days_ago": 15,
                        "order_type": "credit_order",
                        "raw_message": "2 kg oats aur 1 jar honey likh lena please",
                        "items": [
                            ("Rolled Oats", 2, "kg", 170.0),
                            ("Honey Jar", 1, "pcs", 240.0),
                        ],
                        "paid_amount": 0.0,
                    }
                ],
            },
            {
                "name": "Manoj Tiwari",
                "aliases": ["Manoj ji", "Tiwari bhai"],
                "phone_masked": "+91 90••••1108",
                "notes": "Morning shopper; pays every Saturday.",
                "orders": [
                    {
                        "days_ago": 5,
                        "order_type": "credit_order",
                        "raw_message": "3 kg aalu, 2 kg pyaaz, 1 kg chana dal likh do",
                        "items": [
                            ("Potato", 3, "kg", 30.0),
                            ("Onion", 2, "kg", 42.0),
                            ("Chana Dal", 1, "kg", 98.0),
                        ],
                        "paid_amount": 150.0,
                    }
                ],
            },
        ],
    },
    {
        "email": "sunita@provision-demo.in",
        "name": "Sunita Devi",
        "shop_name": "Sunita Provision & Daily Needs",
        "password": "demo1234",
        "customers": [
            {
                "name": "Kamlesh Patel",
                "aliases": ["Patel ji", "Kamlesh bhai"],
                "phone_masked": "+91 99••••2201",
                "notes": "Runs tailoring shop opposite corner.",
                "orders": [
                    {
                        "days_ago": 17,
                        "order_type": "credit_order",
                        "raw_message": "Didi 3 kg chawal, 1 kg rajma, 1 bottle hair oil likh lena",
                        "items": [
                            ("Kolam Rice", 3, "kg", 75.0),
                            ("Rajma", 1, "kg", 160.0),
                            ("Hair Oil", 1, "pcs", 145.0),
                        ],
                        "paid_amount": 0.0,
                    }
                ],
            },
            {
                "name": "Pooja Kulkarni",
                "aliases": ["Pooja didi", "Kulkarni ji"],
                "phone_masked": "+91 99••••2202",
                "notes": "Buys spices and dry fruits in small packs.",
                "orders": [
                    {
                        "days_ago": 2,
                        "order_type": "credit_order",
                        "raw_message": "500g kaju aur 2 packet haldi masala khate mein",
                        "items": [
                            ("Cashews", 0.5, "kg", 920.0),
                            ("Haldi Powder", 2, "pcs", 45.0),
                        ],
                        "paid_amount": 200.0,
                    }
                ],
            },
            {
                "name": "Harish Bansal",
                "aliases": ["Bansal ji", "Harish uncle"],
                "phone_masked": "+91 99••••2203",
                "notes": "Senior citizen; prefers morning delivery.",
                "orders": [
                    {
                        "days_ago": 21,
                        "order_type": "credit_order",
                        "raw_message": "2 kg daliya, 1 kg suji, 2 soap bar on account",
                        "items": [
                            ("Daliya", 2, "kg", 65.0),
                            ("Suji", 1, "kg", 52.0),
                            ("Bath Soap", 2, "pcs", 40.0),
                        ],
                        "paid_amount": 0.0,
                    }
                ],
            },
            {
                "name": "Neha Chatterjee",
                "aliases": ["Neha ji", "Chatterjee madam"],
                "phone_masked": "+91 99••••2204",
                "notes": "Buys mustard oil and green tea regularly.",
                "orders": [
                    {
                        "days_ago": 0,
                        "order_type": "credit_order",
                        "raw_message": "Didi 2 litre mustard oil aur 1 box green tea bhej dena",
                        "items": [
                            ("Mustard Oil", 2, "litre", 175.0),
                            ("Green Tea Box", 1, "pcs", 190.0),
                        ],
                        "paid_amount": 0.0,
                    }
                ],
            },
            {
                "name": "Imran Sheikh",
                "aliases": ["Imran bhai", "Sheikh ji"],
                "phone_masked": "+91 99••••2205",
                "notes": "Pays every Friday evening.",
                "orders": [
                    {
                        "days_ago": 8,
                        "order_type": "credit_order",
                        "raw_message": "4 kg atta, 2 kg chini, 1 kg chana bhej do",
                        "items": [
                            ("Wheat Atta", 4, "kg", 45.0),
                            ("Sugar", 2, "kg", 46.0),
                            ("Kala Chana", 1, "kg", 88.0),
                        ],
                        "paid_amount": 200.0,
                    }
                ],
            },
            {
                "name": "Kavita Reddy",
                "aliases": ["Kavita ji", "Reddy madam"],
                "phone_masked": "+91 99••••2206",
                "notes": "Prefers English receipts.",
                "orders": [
                    {
                        "days_ago": 1,
                        "order_type": "paid_order",
                        "raw_message": "2 kg idli rava, 1 kg urad dal - paid 240 cash",
                        "items": [
                            ("Idli Rava", 2, "kg", 55.0),
                            ("Urad Dal", 1, "kg", 130.0),
                        ],
                        "paid_amount": 240.0,
                    }
                ],
            },
            {
                "name": "Rajiv Malhotra",
                "aliases": ["Rajiv bhai", "Malhotra ji"],
                "phone_masked": "+91 99••••2207",
                "notes": "Buys cold drinks and snacks on weekends.",
                "orders": [
                    {
                        "days_ago": 15,
                        "order_type": "credit_order",
                        "raw_message": "2 bottle cold drink aur 4 packet namkeen likh lo",
                        "items": [
                            ("Cold Drink 2L", 2, "pcs", 95.0),
                            ("Namkeen Mix", 4, "pcs", 45.0),
                        ],
                        "paid_amount": 0.0,
                    }
                ],
            },
            {
                "name": "Shabana Begum",
                "aliases": ["Shabana ji", "Begum aunty"],
                "phone_masked": "+91 99••••2208",
                "notes": "Regular tea and detergent buyer.",
                "orders": [
                    {
                        "days_ago": 6,
                        "order_type": "credit_order",
                        "raw_message": "1 kg detergent powder aur 250g elaichi tea likh lena",
                        "items": [
                            ("Detergent Powder", 1, "kg", 125.0),
                            ("Elaichi Tea", 0.25, "kg", 480.0),
                        ],
                        "paid_amount": 100.0,
                    }
                ],
            },
        ],
    },
]

# ~44 synthetic WhatsApp/SMS sample messages (English, Hindi, Hinglish, Marathi, Gujarati)
SAMPLE_MESSAGES_BY_EMAIL: dict[str, list[dict[str, str]]] = {
    "ramesh@kirana-demo.in": [
        {"channel": "whatsapp", "lang": "hinglish", "label": "Credit order (Hinglish)", "text": "Sharma ji: bhaiya 2 kg atta, 1 litre tel likha lena"},
        {"channel": "sms", "lang": "hinglish", "label": "Payment (Hinglish)", "text": "Rekha didi: 200 de diye"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Hindi number words", "text": "Meena didi: paanch kilo chawal aur aadha litre desi ghee khate mein likh do"},
        {"channel": "whatsapp", "lang": "hi", "label": "Hindi (हिन्दी)", "text": "मनोज जी: भैया दो किलो चीनी और एक पैकेट चाय पत्ती उधार लिख लेना"},
        {"channel": "whatsapp", "lang": "mr", "label": "Marathi (मराठी)", "text": "मीना जी: दादा दोन किलो तांदूळ आणि एक किलो साखर खात्यावर लिहा"},
        {"channel": "whatsapp", "lang": "gu", "label": "Gujarati (ગુજરાતી)", "text": "રેખા દીદી: ૨૦૦ રૂપિયા UPI થી જમા કર્યા છે"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Ambiguous customer", "text": "Sharma ko 2 packet bread aur 1 litre doodh bhej dena"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Missing price check", "text": "Ananya ji: bhaiya 3 kg organic quinoa aur 2 packet makhana bhej do"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Partial payment", "text": "Suresh bhai: 4 litre doodh 264 ka hua, 150 abhi le lo baki likh lena"},
        {"channel": "sms", "lang": "hinglish", "label": "UPI payment", "text": "Deepak Sharma: 150 UPI kar diya hai phonepe par check kar lo"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Balance query", "text": "Rekha Gupta: bhaiya mera total kitna baaki hai abhi?"},
        {"channel": "whatsapp", "lang": "en", "label": "English credit order", "text": "Farhan bhai: Please send 2 kg basmati rice 190 and 1 kg toor dal 155 on account"},
        {"channel": "whatsapp", "lang": "hi", "label": "Hindi payment", "text": "सुरेश भाई: 300 रुपये नकद दे दिए खाते में जमा कर लेना"},
        {"channel": "whatsapp", "lang": "mr", "label": "Marathi credit order", "text": "अनन्या ताई: अर्धा किलो तूप 320 आणि 1 लिटर दूध 66 खात्यावर लिहा"},
        {"channel": "whatsapp", "lang": "gu", "label": "Gujarati credit order", "text": "દીપક શર્મા: ભાઈ ૨ કિલો લોટ 96 અને ૧ કિલો ગોળ 60 ઉધાર લખજો"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Alias recognition", "text": "Sharma uncle: ek kilo besan 90 aur dedh kilo aalu 45 bhejwa do"},
        {"channel": "sms", "lang": "en", "label": "English paid order", "text": "Farhan Khan: 1 kg coffee 320 and 2 pcs chocolate 100 paid cash 420"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Hindi number 'dhai'", "text": "Manoj Tiwari: dhai kilo atta aur ek litre sarson tel likh lena"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Unknown sender", "text": "bhaiya 1 kg paneer aur 2 packet butter jaldi bhej do"},
        {"channel": "whatsapp", "lang": "en", "label": "History query", "text": "Meena didi: last month maine kitna rice liya tha?"},
        {"channel": "sms", "lang": "hinglish", "label": "Full settlement note", "text": "Ananya Joshi: 580 GPay kar diya sab hisab clear"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Mixed Hinglish order", "text": "Rekha ji: 2 kg moong dal at 130/kg and 1 pack poha 35 likh lo"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Small credit item", "text": "Deepak Sharma: 3 packet maggi 42 aur ek bottle ketchup 110 khate mein"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Hindi 'sawa' qty", "text": "Sharma ji: sawa kilo paneer khate mein likhna"},
    ],
    "sunita@provision-demo.in": [
        {"channel": "whatsapp", "lang": "hinglish", "label": "Credit order (Hinglish)", "text": "Patel ji: didi 2 kg atta, 1 litre tel likha lena"},
        {"channel": "sms", "lang": "hinglish", "label": "Payment (Hinglish)", "text": "Harish uncle: 200 de diye"},
        {"channel": "whatsapp", "lang": "mr", "label": "Marathi (मराठी)", "text": "Pooja Kulkarni: ताई दोन किलो तांदूळ 150 आणि अर्धा किलो साखर 24 खात्यावर लिहा"},
        {"channel": "whatsapp", "lang": "gu", "label": "Gujarati (ગુજરાતી)", "text": "Kamlesh Patel: કાકા ૨ કિલો ખાંડ અને ૧ લિટર તેલ ઉધાર લખજો"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Hindi number words", "text": "Imran bhai: teen kilo chawal aur aadha kilo rajma khate mein likh do"},
        {"channel": "whatsapp", "lang": "hi", "label": "Hindi (हिन्दी)", "text": "शबाना जी: दीदी दो किलो चीनी और एक किलो आटा उधार लिख लेना"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Unknown sender", "text": "didi 2 packet namkeen aur 1 bottle cold drink bhej dena"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Missing price check", "text": "Pooja didi: 2 kg dry fig anjeer aur 1 jar almond butter bhej do"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Partial payment", "text": "Malhotra ji: 2 bottle cold drink 190 ka hua, 100 cash le lo baki likh lena"},
        {"channel": "sms", "lang": "hinglish", "label": "UPI payment", "text": "Neha ji: 300 GPay kar diya hai check kar lo"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Balance query", "text": "Kamlesh Patel: didi mera kitna baaki hai?"},
        {"channel": "whatsapp", "lang": "en", "label": "English credit order", "text": "Kavita ji: Please send 3 kg idli rava 165 and 1 kg urad dal 130 on credit"},
        {"channel": "whatsapp", "lang": "hi", "label": "Hindi payment", "text": "इमरान भाई: 250 रुपये यूपीआई कर दिए हैं जमा कर लेना"},
        {"channel": "whatsapp", "lang": "mr", "label": "Marathi payment", "text": "Pooja didi: 350 UPI केले आहेत खात्यात जमा करा"},
        {"channel": "whatsapp", "lang": "gu", "label": "Gujarati payment", "text": "Patel ji: 300 રૂપિયા રોકડા આપ્યા ખાતામાં જમા કરજો"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Alias recognition", "text": "Bansal ji: ek kilo suji 52 aur do soap bar 80 bhejwa do"},
        {"channel": "sms", "lang": "en", "label": "English paid order", "text": "Kavita Reddy: 1 litre mustard oil 175 and 1 kg salt 28 paid 203 via UPI"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Hindi 'dedh' qty", "text": "Shabana Begum: dedh kilo detergent powder aur ek packet tea likh lena"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Ambiguous/unpriced", "text": "Rajiv bhai: didi sham ki party ke liye chips aur paneer bhej do"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "History query", "text": "Neha Chatterjee: pichli baar maine kaun sa oil liya tha?"},
        {"channel": "sms", "lang": "hinglish", "label": "Payment clearance", "text": "Pooja Kulkarni: 350 Paytm bhej diya hai"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Mixed Hinglish order", "text": "Imran Sheikh: 5 kg atta at 45/kg and 1 kg chana 88 khate mein"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Small credit item", "text": "Patel ji: 4 packet biscuit 40 aur 1 box matchbox 15 likh do"},
        {"channel": "whatsapp", "lang": "hinglish", "label": "Hindi 'paanch' qty", "text": "Harish Bansal: paanch packet daliya khate mein likhna"},
    ],
}


def _iso_days_ago(days: int) -> str:
    dt = datetime.now(timezone.utc) - timedelta(days=days)
    return dt.isoformat(timespec="seconds")


def seed_shopkeeper_customers_and_ledger(
    conn: sqlite3.Connection, shopkeeper_id: int, shopkeeper_spec: dict[str, Any]
) -> None:
    """Seed fictional customers, orders, items, and immutable ledger entries for one shopkeeper."""
    for cust in shopkeeper_spec["customers"]:
        cust_cur = conn.execute(
            """
            INSERT INTO customers (shopkeeper_id, name, aliases_json, phone_masked, notes, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                shopkeeper_id,
                cust["name"],
                json.dumps(cust["aliases"]),
                cust["phone_masked"],
                cust["notes"],
                _iso_days_ago(30),
            ),
        )
        customer_id = int(cust_cur.lastrowid)

        for order in cust["orders"]:
            created_at = _iso_days_ago(int(order["days_ago"]))
            items = order["items"]
            total_amount = round(sum(float(q) * float(p) for _, q, _, p in items), 2)
            paid_amount = round(float(order["paid_amount"]), 2)
            order_type = str(order["order_type"])

            ord_cur = conn.execute(
                """
                INSERT INTO orders (
                    shopkeeper_id, customer_id, order_type, raw_message,
                    total_amount, paid_amount, status, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, 'confirmed', ?)
                """,
                (
                    shopkeeper_id,
                    customer_id,
                    order_type,
                    order["raw_message"],
                    total_amount,
                    paid_amount,
                    created_at,
                ),
            )
            order_id = int(ord_cur.lastrowid)

            for item_name, qty, unit, unit_price in items:
                line_total = round(float(qty) * float(unit_price), 2)
                conn.execute(
                    """
                    INSERT INTO order_items (order_id, item_name, qty, unit, unit_price, line_total)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (order_id, item_name, float(qty), unit, float(unit_price), line_total),
                )

            if total_amount > 0:
                conn.execute(
                    """
                    INSERT INTO ledger_entries (
                        shopkeeper_id, customer_id, order_id, entry_type, direction, amount, note, created_at
                    )
                    VALUES (?, ?, ?, 'order_debit', 'debit', ?, ?, ?)
                    """,
                    (
                        shopkeeper_id,
                        customer_id,
                        order_id,
                        total_amount,
                        f"Order #{order_id}",
                        created_at,
                    ),
                )

            if paid_amount > 0:
                conn.execute(
                    """
                    INSERT INTO ledger_entries (
                        shopkeeper_id, customer_id, order_id, entry_type, direction, amount, note, created_at
                    )
                    VALUES (?, ?, ?, 'payment_credit', 'credit', ?, ?, ?)
                    """,
                    (
                        shopkeeper_id,
                        customer_id,
                        order_id,
                        paid_amount,
                        f"Payment received ({order_type})",
                        created_at,
                    ),
                )


def seed_if_empty() -> None:
    """Seed the two synthetic demo shopkeepers and their data if the database is empty."""
    with get_db() as conn:
        existing = conn.execute("SELECT COUNT(*) AS cnt FROM shopkeepers").fetchone()["cnt"]
        if int(existing) > 0:
            return
        for spec in DEMO_SHOPKEEPERS:
            cur = conn.execute(
                """
                INSERT INTO shopkeepers (email, name, shop_name, password_hash, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    spec["email"],
                    spec["name"],
                    spec["shop_name"],
                    hash_password(spec["password"]),
                    _iso_days_ago(45),
                ),
            )
            shopkeeper_id = int(cur.lastrowid)
            seed_shopkeeper_customers_and_ledger(conn, shopkeeper_id, spec)


def reseed_shopkeeper_data(shopkeeper_id: int, email: str) -> bool:
    """Re-seed demo customers and ledger entries for an existing demo shopkeeper."""
    spec = next((s for s in DEMO_SHOPKEEPERS if s["email"].lower() == email.lower()), None)
    if spec is None:
        return False
    with get_db() as conn:
        existing_cust = conn.execute(
            "SELECT COUNT(*) AS cnt FROM customers WHERE shopkeeper_id = ?",
            (shopkeeper_id,),
        ).fetchone()["cnt"]
        if int(existing_cust) > 0:
            return False
        seed_shopkeeper_customers_and_ledger(conn, shopkeeper_id, spec)
    return True


def get_samples_for_shopkeeper(email: str) -> list[dict[str, str]]:
    """Return synthetic sample WhatsApp/SMS messages for the logged-in shopkeeper."""
    return SAMPLE_MESSAGES_BY_EMAIL.get(
        email.lower(), SAMPLE_MESSAGES_BY_EMAIL["ramesh@kirana-demo.in"]
    )
