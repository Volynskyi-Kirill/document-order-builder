"""Static readers. No Office, formula evaluation, external relationships or writes."""

import datetime as dt
import re
import subprocess
import zipfile
import xml.etree.ElementTree as ET

MONTHS = {
    m: i + 1
    for names in (
        "січня лютого березня квітня травня червня липня серпня вересня жовтня листопада грудня",
        "января февраля марта апреля мая июня июля августа сентября октября ноября декабря",
    )
    for i, m in enumerate(names.split())
}
UNKNOWN = {"kind": "MISSING"}
RELIABLE = {"FULL", "YEAR_ONLY", "BLANK"}
ACCOUNT = ["invoice", "act", "contract"]


def parse_date(raw):
    if isinstance(raw, dt.date):
        return dict(kind="FULL", value=raw.isoformat()[:10])
    s = re.sub('[«»“”„"’‘]', "", str(raw).lower().strip())
    s = re.sub(r"\s*(?:року|года|[рг]\.?)$", "", s).strip()
    if re.fullmatch(r"[_\s.]+", s) and "_" in s:
        return dict(kind="BLANK")
    year = re.fullmatch(r"[_\s.]*(\d{4})", s)
    if year and int(year[1]) > 0:
        return dict(kind="YEAR_ONLY", year=int(year[1]))
    s = s.rstrip(".")
    match = re.fullmatch(
        r"(\d{1,2})[\s./-]+(\d{1,2}|[а-яіїє]+)[\s./-]+(\d{4}|\d{2})", s
    )
    try:
        if match:
            d, m, y = match.groups()
            return parse_date(
                dt.date(
                    int("20" + y if len(y) == 2 else y), int(MONTHS.get(m, m)), int(d)
                )
            )
        if re.fullmatch(r"\d{4}-\d\d-\d\d", s):
            return parse_date(dt.date.fromisoformat(s))
    except ValueError:
        return dict(kind="ERROR")
    if len(re.findall(r"\b\d{4}\b", s)) > 1:
        return dict(kind="AMBIGUOUS")
    return dict(kind="UNSUPPORTED") if s else UNKNOWN


def common(values):
    if not values:
        return UNKNOWN
    return values[0] if all(v == values[0] for v in values) else dict(kind="AMBIGUOUS")


def office_zip(path):
    # Legacy OLE containers can include embedded ZIPs with their own central directory.
    with path.open("rb") as stream:
        return stream.read(4) == b"PK\x03\x04"


def word_text(path):
    if path.suffix.lower() == ".doc" and not office_zip(path):
        return subprocess.check_output(
            ["antiword", "-w", "0", "-m", "UTF-8.txt", str(path)],
            stderr=subprocess.DEVNULL,
            timeout=15,
        ).decode()
    with zipfile.ZipFile(path) as book:
        lines = []
        for part in sorted(book.namelist()):
            if not re.fullmatch(r"word/(document|header\d+)\.xml", part):
                continue
            root = ET.fromstring(book.read(part))
            for p in root.iter(
                "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p"
            ):
                lines.append(
                    "".join(
                        "\t" if node.tag.endswith("}tab") else node.text or ""
                        for node in p.iter()
                        if node.tag.endswith(("}t", "}tab"))
                    )
                )
        return "\n".join(lines)


def protocol(text):
    # Adapt the automation's first-heading window, standalone cell and tab rules.
    cells = [s.strip() for s in re.split(r"[|\r\n\f]", text) if s.strip()]
    compact = "\n".join(cells)
    heading = re.search(
        r"(?im)^п\s*р\s*о\s*т\s*о\s*к\s*о\s*л\s*(?:№|N)\s*([\d/-]+)", compact[:2400]
    )
    evidence = []
    pos = 0
    exclude = (
        r"видан[ео]|чинн.*до|повірк|свідоцтв|сертиф[іи]кат|действител|выдан|поверк"
    )
    for i, line in enumerate(cells):
        distance = abs(pos - heading.start()) if heading else pos
        pos += len(line) + 1
        if distance > 600 or not heading:
            continue
        if i and re.search(exclude, cells[i - 1], re.I):
            continue
        candidate = re.sub(
            r"(?i)^(?:дата(?: вимірювання| измерений)?\s*:?\s*|(?:перевірк[аи]|вимірювання).*?\t+)",
            "",
            line,
        )
        value = parse_date(candidate)
        if value["kind"] in {"YEAR_ONLY", "BLANK"} and not re.search(
            r'[_«“„"]|^дата', line, re.I
        ):
            continue
        if re.search(r"\d{1,2}[-–]\d{1,2}.*[а-яіїє]+\s+\d{4}", candidate, re.I):
            value = dict(kind="AMBIGUOUS")
        if value["kind"] in RELIABLE | {"ERROR", "AMBIGUOUS"}:
            evidence.append(
                dict(
                    field="measurement", location=str(i + 1), raw=line[:200], date=value
                )
            )
    return dict(
        dates={"measurement": common([e["date"] for e in evidence])},
        numbers={"measurement": heading[1]} if heading else {},
        evidence=evidence,
    )


def column(index):
    return (column(index // 26 - 1) if index >= 26 else "") + chr(65 + index % 26)


HEADER = re.compile(
    r"^\s*(?:(рахунок|сч[её]т)(?:\s*[-–—]?\s*фактура| на оплату)?|(акт)(?: виконаних робіт)?|(?:(?:по|до|за)\s+)?договор[уа]?)\s*(?:№|N)\s*([\w./-]+)\s*(.*)$",
    re.I | re.S,
)
FROM = re.compile(r"^(?:від|вiд|от)\s*", re.I)


def accounting(sheets):
    evidence, context = [], {}
    unrelated = False
    for name, rows in sheets:
        hits = []
        for y, row in enumerate(rows):
            for x, cell in enumerate(row):
                if not cell:
                    continue
                text = str(cell).strip()
                if re.fullmatch(
                    r"замовник|покупець|заказчик|всього|итого", text.rstrip(": "), re.I
                ):
                    value = next((v for v in row[x + 1 :] if v), None)
                    if isinstance(value, (float, int)) and text.lower().startswith(
                        ("всього", "итого")
                    ):
                        context.setdefault("total", str(value))
                    elif isinstance(value, str) and not text.lower().startswith(
                        ("всього", "итого")
                    ):
                        context.setdefault("customer", value[:140])
                if re.match(
                    "(?i)^(на отримання від|податкова накладна|довіреність|банківська виписка)",
                    text,
                ):
                    unrelated = True
                m = HEADER.match(text)
                if not m:
                    continue
                field = "invoice" if m[1] else "act" if m[2] else "contract"
                raw = FROM.sub("", m[4]).strip()
                at = (y, x)
                if not raw:
                    # Merged headers leave blank columns up to the next cell.
                    right = next(
                        (k for k in range(x + 1, len(row)) if row[k]), len(row)
                    )
                    for j, k in [(y, right), (y + 1, x)]:
                        if j >= len(rows) or k >= len(rows[j]):
                            continue
                        other = rows[j][k]
                        if (
                            isinstance(other, dt.date)
                            or FROM.match(str(other).strip())
                            or isinstance(other, str)
                            and parse_date(other)["kind"] in {"FULL", "BLANK"}
                        ):
                            raw = (
                                other
                                if isinstance(other, dt.date)
                                else FROM.sub("", str(other).strip())
                            )
                            at = (j, k)
                            break
                j, k = at
                hits.append(
                    (
                        y,
                        dict(
                            field=field,
                            number=m[3],
                            location=f"{name}!{column(k)}{j + 1}",
                            raw=(text if at == (y, x) else text + " " + str(raw))[:200],
                            date=parse_date(raw),
                        ),
                    )
                )
        acts = [y for y, e in hits if e["field"] == "act"]
        evidence.extend(
            e for y, e in hits if e["field"] != "contract" or any(a <= y for a in acts)
        )
    dates, numbers = {}, {}
    for field in ACCOUNT:
        group = [e for e in evidence if e["field"] == field]
        nums = {e["number"] for e in group}
        if len(nums) == 1:
            numbers[field] = nums.pop()
        dates[field] = (
            common([e["date"] for e in group])
            if len(nums) <= 1
            else dict(kind="AMBIGUOUS")
        )
    if unrelated and not evidence:
        context["exclude"] = True
    return dict(dates=dates, numbers=numbers, evidence=evidence, **context)


def workbook(path):
    from python_calamine import CalamineWorkbook

    if office_zip(path):
        with zipfile.ZipFile(path) as archive:
            if "word/document.xml" in archive.namelist():
                return dict(exclude=True, dates={}, numbers={}, evidence=[])
    with CalamineWorkbook.from_path(str(path)) as book:

        def sheets():
            for name in book.sheet_names:
                sheet = book.get_sheet_by_name(name)
                if sheet.end and (sheet.end[0] + 1) * (sheet.end[1] + 1) > 2000000:
                    raise ValueError("oversized sheet")
                yield name, sheet.to_python(skip_empty_area=False)

        return accounting(sheets())
