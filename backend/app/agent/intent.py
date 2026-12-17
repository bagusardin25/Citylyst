"""Free-text intent: budget, city, area, business wishes, goals and profile hints from one sentence.

People type "Saya punya dana 20 juta, kira-kira cocok bangun usaha apa ya di kota saya, Lumajang?" rather
than "Rp20M in Lumajang". This turns such a sentence into the structured inputs the engine takes, with no
model call: every value it returns is read from the text or from the city's own place index, so the
person can see (and correct) what was understood before anything is ranked. Nothing is guessed: a
budget that is not in the text stays None and the caller decides the default.
"""

from __future__ import annotations

import re
import unicodedata

from app import engine
from app.store import RegionData


# --------------------------------------------------------------------------------------------- text
def normalize(text: str) -> str:
    """Lowercase, accents stripped, hyphens and slashes between words turned into spaces."""
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii").lower()
    text = re.sub(r"(?<=[a-z])[-/](?=[a-z])", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _has_phrase(text: str, phrase: str) -> bool:
    return re.search(rf"(?<![a-z0-9]){re.escape(phrase)}(?![a-z0-9])", text) is not None


# ------------------------------------------------------------------------------------------ numbers
SCALE = {
    "triliun": 1e12,
    "miliar": 1e9,
    "milyar": 1e9,
    "billion": 1e9,
    "bn": 1e9,
    "juta": 1e6,
    "jt": 1e6,
    "jeti": 1e6,
    "million": 1e6,
    "mio": 1e6,
    "ribu": 1e3,
    "rb": 1e3,
    "thousand": 1e3,
    "k": 1e3,
    "m": 1e6,  # "Rp50M"; a tiny value with M ("1,5M") means miliar, see _scale_value
    "b": 1e9,
}
UNITS_ID = {
    "nol": 0, "satu": 1, "dua": 2, "tiga": 3, "empat": 4, "lima": 5,
    "enam": 6, "tujuh": 7, "delapan": 8, "sembilan": 9,
}
UNITS_EN = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40,
    "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}
NUMBER_WORDS = set(UNITS_ID) | set(UNITS_EN) | {
    "sepuluh", "sebelas", "seratus", "seribu", "setengah", "belas", "puluh", "ratus", "hundred", "half", "a",
}
# "sejuta", "semiliar", "seratus juta": the "se-" prefix means one
SE_SCALE = {"sejuta": 1e6, "semiliar": 1e9, "semilyar": 1e9, "seribu": 1e3}

_SCALE_RE = "|".join(sorted(SCALE, key=len, reverse=True))
DIGIT_MONEY = re.compile(
    rf"(?:(?:rp|idr)\.?\s*)?(\d+(?:[.,]\d+)*)\s*(?:an\s*|-an\s*)?({_SCALE_RE})?(?![a-z])",
)


def _parse_digits(raw: str) -> float | None:
    raw = raw.strip(".,")
    if re.fullmatch(r"\d{1,3}([.,]\d{3})+", raw):  # 50.000.000 or 50,000,000
        return float(re.sub(r"[.,]", "", raw))
    try:
        return float(raw.replace(",", "."))
    except ValueError:
        return None


def _scale_value(value: float, unit: str | None, has_currency: bool) -> float | None:
    if unit:
        if unit == "m" and value < 5:  # "1,5M" / "Rp2M": Indonesian shorthand for miliar
            return value * 1e9
        if unit == "k" and not has_currency:
            return None  # "3k" without Rp is rarely money in this context
        return value * SCALE[unit]
    if has_currency:
        return value * 1e6 if value < 10_000 else value  # bare "Rp50" is shorthand for millions
    return None


def _words_to_number(words: list[str]) -> float | None:
    """'dua ratus lima puluh' -> 250, 'tiga belas' -> 13, 'satu setengah' -> 1.5, 'two hundred fifty' -> 250."""
    total = 0.0
    pending = 0.0  # the digit group not yet multiplied by puluh / ratus
    seen = False
    for w in words:
        if w in UNITS_ID:
            pending += UNITS_ID[w]
        elif w in UNITS_EN:
            pending += UNITS_EN[w]
        elif w == "sepuluh":
            total += 10
        elif w == "sebelas":
            total += 11
        elif w == "seratus":
            total += 100
        elif w == "seribu":
            total += 1000
        elif w == "belas":
            total += (pending or 1) + 10
            pending = 0
        elif w == "puluh":
            total += (pending or 1) * 10
            pending = 0
        elif w in ("ratus", "hundred"):
            total += (pending or 1) * 100
            pending = 0
        elif w in ("setengah", "half"):
            pending += 0.5
        elif w == "a":
            continue
        else:
            return None
        seen = True
    total += pending
    return total if seen and total > 0 else None


def money_mentions(text: str) -> list[dict]:
    """Every amount of money in the normalized text with its span: digits ('50 juta', 'Rp50.000.000', '100jt',
    '50an juta', '1,5M') and words ('dua puluh juta', 'seratus juta', 'setengah miliar', 'sejuta')."""
    found: list[dict] = []
    for m in DIGIT_MONEY.finditer(text):
        value = _parse_digits(m.group(1))
        if value is None or value <= 0:
            continue
        has_currency = bool(re.match(r"(rp|idr)", m.group(0)))
        unit = m.group(2)
        # "3 km", "12 bulan": a number followed by another unit word is not money
        tail = text[m.end(): m.end() + 8]
        if not unit and re.match(r"\s*(km|kilo|meter|m2|bulan|tahun|hari|orang|jam|%|persen)", tail):
            continue
        amount = _scale_value(value, unit, has_currency)
        if amount is None:
            continue
        mention = {"value": amount, "start": m.start(), "end": m.end()}
        if unit == "m" and value < 5:
            # Read as miliar above; a monthly amount (rent, income) may still mean million, see parse_money.
            mention["million_reading"] = value * 1e6
        found.append(mention)

    tokens = list(re.finditer(r"[a-z]+", text))
    i = 0
    while i < len(tokens):
        word = tokens[i].group(0)
        if word in SE_SCALE:
            found.append({"value": SE_SCALE[word], "start": tokens[i].start(), "end": tokens[i].end()})
            i += 1
            continue
        if word not in NUMBER_WORDS or word == "a":
            i += 1
            continue
        j = i
        while j < len(tokens) and tokens[j].group(0) in NUMBER_WORDS:
            j += 1
        if j < len(tokens) and tokens[j].group(0) in SCALE and tokens[j].group(0) not in ("m", "b", "k"):
            number = _words_to_number([t.group(0) for t in tokens[i:j]])
            if number:
                found.append(
                    {"value": number * SCALE[tokens[j].group(0)], "start": tokens[i].start(), "end": tokens[j].end()}
                )
            i = j + 1
        else:
            i = j
    found.sort(key=lambda f: f["start"])
    # Drop a word match that sits inside a digit match (cannot happen often, but keep spans disjoint).
    out: list[dict] = []
    for f in found:
        if out and f["start"] < out[-1]["end"]:
            continue
        out.append(f)
    return out


RENT_WORDS = ("sewa", "kontrak", "rent", "lease")
INCOME_WORDS = (
    "penghasilan", "pendapatan", "gaji", "income", "untung", "laba", "profit", "omzet", "omset", "keuntungan",
    "take home",
)
OTHER_MONEY_WORDS = RENT_WORDS + INCOME_WORDS + (
    "harga", "biaya", "cicilan", "pinjaman", "utang", "hutang", "price", "cost", "fee", "salary", "spend",
)
BUDGET_WORDS = (
    "modal", "dana", "budget", "anggaran", "tabungan", "pesangon", "uang", "capital", "invest", "investasi",
    "punya", "have", "siapkan", "menyiapkan",
)
PER_MONTH = re.compile(r"^\s*(per\s*bulan|perbulan|sebulan|/\s*bulan|/\s*bln|tiap\s*bulan|setiap\s*bulan|a\s*month|per\s*month|/\s*month|/mo)")


def _classify_money(text: str, m: dict) -> str:
    before = text[max(0, m["start"] - 40): m["start"]]
    after = text[m["end"]: m["end"] + 18]
    near_before = " ".join(before.split()[-5:])
    if any(_has_phrase(near_before, w) for w in RENT_WORDS):
        return "rent"
    if any(_has_phrase(near_before, w) for w in INCOME_WORDS):
        return "income"
    if PER_MONTH.match(after):
        return "income" if not any(_has_phrase(near_before, w) for w in BUDGET_WORDS) else "budget"
    if any(_has_phrase(near_before, w) for w in OTHER_MONEY_WORDS):
        return "other"
    return "budget"


def parse_money(text: str) -> dict:
    """Budget (with an optional range), monthly income target and rent, each from its own amount."""
    mentions = money_mentions(text)
    budget: float | None = None
    budget_range: tuple[float, float] | None = None
    income: float | None = None
    rent: float | None = None
    for idx, m in enumerate(mentions):
        kind = _classify_money(text, m)
        if kind == "budget" and budget is None:
            budget = m["value"]
            # "30-50 juta", "30 sampai 50 juta", "antara 30 hingga 50 juta": the upper end is what they can put in
            if idx + 1 < len(mentions):
                nxt = mentions[idx + 1]
                between = text[m["end"]: nxt["start"]]
                if re.fullmatch(r"\s*(-|–|sampai|hingga|s/d|sd|to|ke)\s*", between):
                    lo = m["value"]
                    hi = nxt["value"]
                    if hi > lo:
                        budget_range = (lo, hi)
                        budget = hi
        elif kind == "income" and income is None:
            income = m.get("million_reading", m["value"])
        elif kind == "rent" and rent is None:
            # "rent Rp4M a month" is Rp4 million: a micro business never pays miliar in monthly rent.
            rent = m.get("million_reading", m["value"])
    # "30-50 juta" with the unit only after the second number: the first is a bare digit, not a mention
    if budget is not None and budget_range is None:
        bare = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:-|–|sampai|hingga|s/d)\s*(\d+(?:[.,]\d+)?)\s*(juta|jt|miliar|milyar)", text)
        if bare:
            lo, hi, unit = float(bare.group(1).replace(",", ".")), float(bare.group(2).replace(",", ".")), bare.group(3)
            if hi > lo and abs(hi * SCALE[unit] - budget) < 1:
                budget_range = (lo * SCALE[unit], hi * SCALE[unit])
    return {"budget_idr": budget, "budget_range": budget_range, "income_idr": income, "rent_idr": rent}


# --------------------------------------------------------------------------------------------- city
CITY_ALIASES: dict[str, tuple[str, ...]] = {
    "surabaya": ("surabaya", "sby", "suroboyo", "kota pahlawan"),
    "malang": ("malang", "kota malang", "mlg", "ngalam", "kabupaten malang", "kab malang"),
    "lumajang": ("lumajang", "kabupaten lumajang", "kab lumajang", "lmj"),
}
# Places people may name that the app has no data for: said plainly instead of silently using another city.
OTHER_CITIES = (
    "jakarta", "bandung", "sidoarjo", "gresik", "jember", "probolinggo", "pasuruan", "kediri", "blitar",
    "yogyakarta", "jogja", "jogjakarta", "semarang", "solo", "surakarta", "denpasar", "bali", "medan",
    "makassar", "bogor", "depok", "bekasi", "tangerang", "batu", "mojokerto", "banyuwangi", "madiun",
    "bojonegoro", "tuban", "lamongan", "jombang", "nganjuk", "tulungagung", "bondowoso", "situbondo",
    "palembang", "pekanbaru", "balikpapan", "samarinda", "pontianak", "manado", "lombok", "mataram",
)
TOWARD = ("di", "ke", "kota", "daerah", "wilayah", "kawasan", "area", "sekitar", "in", "at", "around", "tinggal")
AWAY = ("dari", "from", "selain", "bukan", "kecuali")


def detect_city(text: str, available: list[str]) -> dict:
    """The supported city the text points at. A city right after 'di/ke/kota/tinggal' beats one after 'dari';
    among equals the later mention wins ('dari Surabaya, mau buka di Malang' -> Malang)."""
    scored: list[tuple[float, int, str]] = []
    for cid, aliases in CITY_ALIASES.items():
        if cid not in available:
            continue
        for alias in aliases:
            for m in re.finditer(rf"(?<![a-z]){re.escape(alias)}(?![a-z])", text):
                prev = text[max(0, m.start() - 24): m.start()].split()[-3:]
                score = 1.0
                if any(w in TOWARD for w in prev):
                    score += 2
                if any(w in AWAY for w in prev):
                    score -= 2
                # "kecamatan lumajang" names a district, not the regency
                if prev and prev[-1] in ("kecamatan", "kec", "kelurahan", "kel", "desa", "jalan", "jl"):
                    score -= 3
                scored.append((score, m.start(), cid))
    unsupported = None
    for name in OTHER_CITIES:
        m = re.search(rf"(?<![a-z]){name}(?![a-z])", text)
        if m:
            prev = text[max(0, m.start() - 24): m.start()].split()[-3:]
            if any(w in TOWARD for w in prev) or not scored:
                unsupported = name.title()
                break
    if not scored:
        return {"city_id": None, "unsupported_city": unsupported}
    best = max(scored, key=lambda s: (s[0], s[1]))
    if best[0] <= 0:
        return {"city_id": None, "unsupported_city": unsupported}
    return {"city_id": best[2], "unsupported_city": unsupported if best[0] < 3 else None}


# --------------------------------------------------------------------------------------------- area
AREA_KINDS = {"kecamatan": 0, "kelurahan": 1, "area": 2, "market": 3, "mall": 3, "station": 3, "campus": 3,
              "hospital": 4, "attraction": 3}
GENERIC_NAMES = {
    "pasar", "kota", "baru", "tengah", "utara", "selatan", "timur", "barat", "kidul", "lor", "wetan", "kulon",
    "jaya", "sari", "mulyo", "rejo", "indah", "permai", "asri", "kampus", "stasiun", "terminal", "rumah",
    "sekolah", "kantor", "jalan", "raya", "dalam", "luar",
}
# Kelurahan names that are also everyday words ("bareng" = together, "nasi padang", "genteng" = roof
# tile): only read as a place right after a location word.
AMBIGUOUS_NAMES = {"bareng", "genteng", "kunir", "padang", "pakis", "kauman", "sawahan", "tempeh", "kasin", "sumber"}
LOCATION_CUES = ("di", "dekat", "daerah", "sekitar", "sekitaran", "kawasan", "area", "wilayah", "kecamatan", "kec",
                 "kelurahan", "kel", "desa", "near", "around", "in", "at")

# A town square named on its own means the city's main square, not a village that happens to be called
# Alun-Alun (Kabupaten Lumajang has one in Ranuyoso, 25 km north of the square people mean).
TOWN_SQUARES = {
    "lumajang": ("Alun-alun Lumajang", (113.2236, -8.1336)),
    "malang": ("Alun-alun Malang", (112.6308, -7.9826)),
}


def detect_area(text: str, region: RegionData) -> dict | None:
    """Longest kecamatan / kelurahan / landmark name in the text, from this city's own place index."""
    city_words = {normalize(a) for aliases in CITY_ALIASES.values() for a in aliases}
    square = TOWN_SQUARES.get(region.id)
    if square and re.search(r"(?<![a-z])alun alun(?![a-z])", text) and not re.search(
        r"(desa|kelurahan|kel)\s+alun alun", text
    ):
        return {"name": square[0], "kind": "landmark", "kecamatan": None, "position": square[1]}
    best: tuple[int, int, dict] | None = None
    for entry in engine._place_index(region):
        kind = entry["kind"]
        if kind not in AREA_KINDS:
            continue
        name = normalize(entry["name"])
        if len(name) < 4 or name in GENERIC_NAMES:
            continue
        for m in re.finditer(rf"(?<![a-z]){re.escape(name)}(?![a-z])", text):
            prev = text[max(0, m.start() - 16): m.start()].split()[-1:]
            explicit = bool(prev) and prev[0] in ("kecamatan", "kec", "kelurahan", "kel", "desa")
            if name in city_words and not explicit:
                continue  # "di Lumajang" is the city; "kecamatan Lumajang" is the district
            if name in AMBIGUOUS_NAMES and not (prev and prev[0] in LOCATION_CUES):
                continue
            wants_kel = bool(prev) and prev[0] in ("kelurahan", "kel", "desa")
            rank = AREA_KINDS[kind]
            if wants_kel and kind == "kecamatan":
                rank = 5
            key = (len(name), -rank)
            if best is None or key > (best[0], best[1]):
                kec = None
                if kind != "kecamatan":
                    sub = entry.get("subtitle") or ""
                    kec = sub.split("·")[-1].strip() if "·" in sub and kind == "kelurahan" else None
                best = (
                    len(name),
                    -rank,
                    {
                        "name": entry["name"],
                        "kind": kind if kind in ("kecamatan", "kelurahan") else ("kelurahan" if kind == "area" else "landmark"),
                        "kecamatan": entry["name"] if kind == "kecamatan" else kec,
                        "position": tuple(entry["position"]),
                    },
                )
    return best[2] if best else None


# "dekat kampus", "near a market": a kind of place, not a named one. The search then keeps only cells with one
# within 1 km (engine.near_anchor_within). A name after the word ("dekat Pasar Atom") is a place, handled by
# detect_area, so the kind is left alone there.
NEAR_ANCHOR_WORDS: dict[str, tuple[str, ...]] = {
    "campus": ("kampus", "universitas", "perguruan tinggi", "campus", "campuses", "university", "universities",
               "college"),
    "school": ("sekolah", "sekolahan", "school", "schools"),
    "market": ("pasar", "pasar tradisional", "market", "markets", "traditional market"),
    "mall": ("mal", "mall", "malls", "pusat perbelanjaan", "shopping centre", "shopping center"),
    "office": ("kantor", "perkantoran", "kawasan perkantoran", "office", "offices"),
    "station": ("stasiun", "terminal", "station", "stations", "bus terminal"),
    "hospital": ("rumah sakit", "rs", "hospital", "hospitals"),
}
NEAR_CUES = ("dekat", "deket", "sekitar", "sekitaran", "area", "kawasan", "lingkungan", "samping", "depan",
             "near", "around", "next to", "close to", "by")
_WORD_TO_KIND = {w: kind for kind, words in NEAR_ANCHOR_WORDS.items() for w in words}


def _alternation(words) -> str:
    """Longest first, so "rumah sakit" wins over a shorter word inside it."""
    return "|".join(re.escape(w) for w in sorted(words, key=len, reverse=True))


_NEAR_ANCHOR = re.compile(
    rf"(?<![a-z0-9])(?:{_alternation(NEAR_CUES)})\s+(?:(?:a|an|the|sebuah)\s+)?({_alternation(_WORD_TO_KIND)})"
    r"(?![a-z0-9])",
    re.IGNORECASE,
)
# Words that may follow the kind without naming a place ("dekat kampus di Malang", "near a campus with ...").
_FOLLOWERS = {"di", "dan", "atau", "yang", "untuk", "biar", "agar", "supaya", "with", "in", "and", "or", "for",
              "that", "so", "please", "ya", "aja", "saja"}


def detect_near_anchor(text: str | None) -> str | None:
    """The kind of place the text wants to be near ("dekat kampus" → campus), or None."""
    if not text:
        return None
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    for m in _NEAR_ANCHOR.finditer(plain):
        nxt = re.match(r"\s+([^\s,.;:!?]+)", plain[m.end():])
        word = nxt.group(1) if nxt else ""
        # A capitalised word or an acronym right after names one place: "dekat Kampus ITS", "near Pasar Atom".
        if word and word.lower() not in _FOLLOWERS and (word[0].isupper() or word.isdigit()):
            continue
        return _WORD_TO_KIND[m.group(1).lower()]
    return None


def parse_distance_km(text: str) -> float | None:
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:km|kilo(?:meter)?)(?![a-z])", text)
    if not m:
        return None
    value = float(m.group(1).replace(",", "."))
    return value if 0 < value <= 50 else None


# ----------------------------------------------------------------------------------------- business
BUSINESS_SYNONYMS: dict[str, tuple[str, ...]] = {
    "laundry": ("laundry", "laundri", "londri", "binatu", "cuci baju", "cuci pakaian", "cuci setrika", "cuci kiloan",
                "laundry kiloan"),
    "pharmacy": ("apotek", "apotik", "pharmacy", "toko obat", "farmasi"),
    "coffee_shop": ("coffee shop", "kedai kopi", "warung kopi", "warkop", "kopi", "kafe", "cafe", "coffee", "ngopi"),
    "eatery": ("warung makan", "rumah makan", "warteg", "restoran", "resto", "katering", "catering", "eatery",
               "jualan makanan", "usaha makanan", "makanan berat", "nasi", "penyetan", "bakso", "mie ayam"),
    "bakery": ("bakery", "toko roti", "roti", "toko kue", "kue", "pastry", "jajanan"),
    "grocery": ("toko kelontong", "kelontong", "sembako", "toko sembako", "minimarket", "mini market", "grocery",
                "warung sembako", "toko kebutuhan"),
    "barbershop": ("barbershop", "barber shop", "barber", "pangkas rambut", "potong rambut", "cukur"),
    "print_copy": ("fotokopi", "fotocopy", "foto kopi", "photocopy", "print copy", "atk", "alat tulis"),
    "moto_repair": ("bengkel motor", "bengkel", "servis motor", "service motor", "montir", "tambal ban",
                    "motorcycle workshop", "sparepart motor", "onderdil"),
    "phone_counter": ("konter hp", "counter hp", "konter", "counter pulsa", "pulsa", "servis hp", "service hp",
                      "aksesoris hp", "handphone", "phone counter", "gadget"),
    "beauty_salon": ("salon kecantikan", "salon", "kecantikan", "make up", "makeup", "rias", "nail art", "spa",
                     "beauty salon", "perawatan wajah"),
    "vehicle_wash": ("cuci motor", "cuci mobil", "car wash", "carwash", "cucian motor", "doorsmeer", "steam motor",
                     "cuci kendaraan", "vehicle wash"),
    "tutoring": ("bimbingan belajar", "bimbel", "les privat", "les", "kursus", "tutoring", "tempat belajar",
                 "bimbingan"),
    "pet_shop": ("pet shop", "petshop", "toko hewan", "grooming", "makanan kucing", "pakan hewan", "hewan peliharaan"),
    "building_supply": ("toko bangunan", "material bangunan", "bahan bangunan", "toko material", "building supply"),
    "digital_printing": ("digital printing", "percetakan", "sablon", "banner", "spanduk", "cetak undangan",
                         "printing"),
}
SECTORS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    # sector id: (phrases, business ids)
    "kuliner": (("kuliner", "makanan", "minuman", "food", "f&b", "fnb", "culinary"), ("eatery", "coffee_shop", "bakery")),
    "otomotif": (("otomotif", "kendaraan", "automotive"), ("moto_repair", "vehicle_wash")),
    "kecantikan": (("perawatan diri", "grooming pria"), ("beauty_salon", "barbershop")),
    "pendidikan": (("pendidikan", "edukasi", "education"), ("tutoring",)),
    "kesehatan": (("kesehatan", "health"), ("pharmacy",)),
    "retail": (("dagang", "jualan barang", "toko", "retail", "ritel"), ("grocery", "phone_counter", "building_supply")),
}
NEGATION = re.compile(r"(?:bukan|selain|jangan|tidak mau|tidak ingin|gak mau|nggak mau|ga mau|ogah|kecuali|"
                      r"hindari|not|no|except|other than|besides)\s+(?:usaha\s+|bisnis\s+|buka\s+)?$")


def detect_business(text: str, available: set[str]) -> dict:
    """Business wishes and exclusions. Longest phrase first, so 'cuci motor' is a vehicle wash and not
    a laundry; a phrase right after 'bukan / selain / jangan' is an exclusion."""
    phrases: list[tuple[str, tuple[str, ...], str]] = []
    for bid, words in BUSINESS_SYNONYMS.items():
        if bid in available:
            phrases.extend((normalize(w), (bid,), "type") for w in words)
    for sector, (words, bids) in SECTORS.items():
        ids = tuple(b for b in bids if b in available)
        if ids:
            phrases.extend((normalize(w), ids, sector) for w in words)
    phrases.sort(key=lambda p: len(p[0]), reverse=True)
    taken: list[tuple[int, int]] = []
    wanted: list[str] = []
    excluded: list[str] = []
    sectors: list[str] = []
    for phrase, ids, tag in phrases:
        for m in re.finditer(rf"(?<![a-z]){re.escape(phrase)}(?![a-z])", text):
            if any(m.start() < e and s < m.end() for s, e in taken):
                continue
            taken.append((m.start(), m.end()))
            before = text[max(0, m.start() - 28): m.start()]
            target = excluded if NEGATION.search(before) else wanted
            for bid in ids:
                if bid not in target:
                    target.append(bid)
            if tag != "type" and target is wanted and tag not in sectors:
                sectors.append(tag)
    wanted = [b for b in wanted if b not in excluded]
    return {"business_ids": wanted, "excluded_business_ids": excluded, "sectors": sectors}


# ------------------------------------------------------------------------------------ goals, profile
GOALS: dict[str, tuple[str, ...]] = {
    "long_term": ("jangka panjang", "berkelanjutan", "long term", "bertahan lama", "awet", "langgeng", "sustainable"),
    "fast_payback": ("cepat balik modal", "balik modal cepat", "cepat kembali modal", "cepat untung", "bep cepat",
                     "quick payback", "fast payback", "cepat bep", "modal cepat kembali"),
    "side_income": ("sampingan", "side hustle", "side business", "part time", "paruh waktu", "usaha tambahan"),
    "passive": ("pasif", "passive", "autopilot", "dikelola orang lain", "tinggal pantau"),
    "full_time": ("full time", "fokus penuh", "penuh waktu", "usaha utama", "mata pencaharian utama"),
    "beginner": ("pemula", "belum pernah", "belum berpengalaman", "belum ada pengalaman", "baru mulai",
                 "pertama kali", "first time", "beginner", "nol pengalaman", "minim pengalaman"),
    "low_risk": ("minim risiko", "risiko rendah", "risiko kecil", "resiko kecil", "resiko rendah", "minim resiko",
                 "low risk", "paling aman", "yang aman", "tidak mau rugi", "nggak mau rugi", "gak mau rugi"),
    "high_risk": ("berani ambil risiko", "berani rugi", "risiko tinggi", "resiko tinggi", "high risk", "agresif",
                  "siap ambil risiko"),
}
SKILLS: dict[str, tuple[str, ...]] = {
    "cooking": ("bisa masak", "jago masak", "hobi masak", "pandai masak", "suka masak", "can cook", "chef",
                "koki", "memasak"),
    "beauty": ("bisa potong rambut", "bisa rias", "bisa make up", "tukang cukur", "penata rambut", "mua",
               "kapster", "hairdresser"),
    "teaching": ("guru", "mengajar", "pengajar", "tutor", "dosen", "teacher", "lulusan pendidikan"),
    "service": ("montir", "mekanik", "teknisi", "bisa servis", "bisa service", "mechanic", "technician"),
    "retail": ("pengalaman dagang", "biasa jualan", "pernah jualan", "pedagang", "sales"),
    "health": ("apoteker", "farmasi", "perawat", "bidan", "tenaga kesehatan", "pharmacist", "nurse"),
    "admin": ("desain grafis", "desainer", "admin", "operator komputer", "designer"),
}
ASSETS: dict[str, tuple[str, ...]] = {
    "owns_space": ("punya ruko", "ruko sendiri", "rumah sendiri", "tempat sendiri", "lahan sendiri",
                   "garasi sendiri", "punya tempat", "punya lahan", "punya garasi", "tanpa sewa", "own space",
                   "own shop", "tidak perlu sewa"),
    "owns_motorbike": ("punya motor", "motor sendiri", "own a motorbike", "own motorbike"),
    "owns_car": ("punya mobil", "mobil sendiri", "own a car", "own car"),
}


def detect_profile(text: str, money: dict) -> tuple[dict, list[str]]:
    goals = [g for g, words in GOALS.items() if any(_has_phrase(text, w) for w in words)]
    profile: dict = {}
    skills = [s for s, words in SKILLS.items() if any(_has_phrase(text, w) for w in words)]
    if skills:
        profile["skills"] = skills
    assets = [a for a, words in ASSETS.items() if any(_has_phrase(text, w) for w in words)]
    if assets:
        profile["assets"] = assets
    if "passive" in goals:
        profile["time"] = "passive"
    elif "side_income" in goals:
        profile["time"] = "part_time"
    elif "full_time" in goals:
        profile["time"] = "full_time"
    if "high_risk" in goals:
        profile["risk"] = "high"
    elif {"low_risk", "beginner", "long_term"} & set(goals):
        # Long-term or first-time: rank on the low end of similar areas, the room that holds up across peers.
        profile["risk"] = "low"
    payback = re.search(r"(?:balik modal|bep|break even|payback|kembali modal)\D{0,20}?(\d{1,2})\s*(bulan|tahun|month|year)", text)
    if payback:
        months = int(payback.group(1)) * (12 if payback.group(2) in ("tahun", "year") else 1)
        profile["payback_months"] = max(6, min(48, months))
    elif "fast_payback" in goals:
        profile["payback_months"] = 12
    if money.get("income_idr"):
        profile["income_target_idr"] = money["income_idr"]
    return profile, goals


FIND_WORDS = re.compile(r"(di ?mana|dimana|lokasi|tempat (yang )?(terbaik|bagus|cocok|strategis)|where|location|spot)")
WHAT_WORDS = re.compile(r"(usaha apa|bisnis apa|jualan apa|buka apa|what business|which business|apa yang cocok)")


def parse_intent(text: str, regions: dict[str, RegionData], default_city: str | None = None) -> dict:
    """Structured inputs from one free-text sentence. Fields the text does not mention stay empty."""
    norm = normalize(text or "")
    available = list(regions)
    city = detect_city(norm, available)
    city_id = city["city_id"]
    city_source = "text" if city_id else "default"
    if not city_id:
        city_id = default_city if default_city in regions else (available[0] if available else None)
    region = regions.get(city_id) if city_id else None

    money = parse_money(norm)
    area = detect_area(norm, region) if region else None
    business = detect_business(norm, set(region.business_types) if region else set())
    profile, goals = detect_profile(norm, money)

    mode_hint = None
    if len(business["business_ids"]) == 1 and FIND_WORDS.search(norm) and not WHAT_WORDS.search(norm):
        mode_hint = "find_location"
    elif WHAT_WORDS.search(norm) or money["budget_idr"]:
        mode_hint = "recommend"

    budget = money["budget_idr"]
    if budget is not None and not (1e6 <= budget <= 5e10):
        budget = None  # "Rp500" or a phone number is not a business budget
    return {
        "city_id": city_id,
        "city_source": city_source,
        "unsupported_city": city["unsupported_city"],
        "budget_idr": budget,
        "budget_range": list(money["budget_range"]) if money["budget_range"] and budget else None,
        "rent_idr": money["rent_idr"],
        "area": (
            {"name": area["name"], "kind": area["kind"], "kecamatan": area["kecamatan"], "position": list(area["position"])}
            if area
            else None
        ),
        "max_distance_km": parse_distance_km(norm),
        "near_anchor_type": detect_near_anchor(text),
        "business_ids": business["business_ids"],
        "excluded_business_ids": business["excluded_business_ids"],
        "sectors": business["sectors"],
        "goals": goals,
        "profile": profile,
        "mode_hint": mode_hint,
    }
