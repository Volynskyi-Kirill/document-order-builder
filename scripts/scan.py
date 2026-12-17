"""One private snapshot for delivery, preparation and incremental extraction."""

import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys

from index_folders import directories, minimum_year, parse, year_directories
from extract import ACCOUNT, RELIABLE, common, protocol, word_text, workbook

VERSION = 4
ROOTS = {
    "protocol": "ARCHIVE_PATH",
    "fop": "ACCOUNTING_FOP_PATH",
    "tov": "ACCOUNTING_TOV_PATH",
}


def walk(folder, extensions, minimum):
    for entry in sorted(folder.iterdir()):
        info = entry.lstat()
        if entry.name.startswith((".", "~")) or getattr(
            info, "st_file_attributes", 0
        ) & (
            stat.FILE_ATTRIBUTE_HIDDEN
            | stat.FILE_ATTRIBUTE_SYSTEM
            | stat.FILE_ATTRIBUTE_REPARSE_POINT
        ):
            continue
        if stat.S_ISDIR(info.st_mode):
            if re.fullmatch("[0-9]{4}", entry.name) and int(entry.name) < minimum:
                continue
            if re.match(
                r"(?i)^(backups?\b|_protocol_.*backup|(?:\d+ )?архив\b|зауваження|замечания)",
                entry.name,
            ):
                continue
            yield from walk(entry, extensions, minimum)
        elif stat.S_ISREG(info.st_mode) and entry.suffix.lower() in extensions:
            yield entry


def packages(root, archive, minimum):
    if archive == "protocol":
        for year in year_directories(root, minimum):
            for top in directories(year):
                if re.match("(?i)шаблон", top.name):
                    continue
                for folder in (
                    directories(top)
                    if len(top.name) == 1 and top.name.isalpha()
                    else [top]
                ):
                    yield folder, year.name, walk(folder, {".doc", ".docx"}, minimum)
    else:
        for path in walk(root, {".xls", ".xlsx"}, minimum):
            year = next(
                (
                    p
                    for p in path.relative_to(root).parts[:-1]
                    if re.fullmatch("[0-9]{4}", p)
                ),
                None,
            )
            if year:
                yield path, year, [path]


def fingerprint(path):
    s = path.stat()
    return [s.st_size, s.st_mtime_ns // 1000]


def scan(root, archive, old, cache, minimum):
    stats = dict(parsed=0, cached=0, failures=0, warnings=0, scanned=0)
    rows = []
    word = archive == "protocol"
    fields = ["measurement"] if word else ACCOUNT
    for folder, year, paths in packages(root, archive, minimum):
        relative = folder.relative_to(root).as_posix()
        key = hashlib.sha256((archive + "/" + relative).encode()).hexdigest()
        files = []
        for path in paths:
            if word and re.match(r"(?i)^(титул|оглавление|коррективы)", path.name):
                continue
            name = path.relative_to(root).as_posix()
            file_id = archive + "/" + name
            fp = fingerprint(path)
            stats["scanned"] += 1
            prev = old.get(file_id, {})
            if prev.get("fp") == fp:
                stats["cached"] += 1
                item = prev
            else:
                try:
                    data = protocol(word_text(path)) if word else workbook(path)
                    stats["parsed"] += 1
                except (ImportError, OSError):
                    raise
                except Exception:
                    data = dict(
                        dates={f: dict(kind="ERROR") for f in fields},
                        evidence=[],
                        numbers={},
                        error=True,
                    )
                if fp != fingerprint(path):
                    raise RuntimeError("File changed during scan")
                item = dict(
                    path=name,
                    fp=fp,
                    extracted=dt.datetime.now(dt.timezone.utc).isoformat(),
                    **data,
                )
            cache[file_id] = item
            if item.get("exclude"):
                continue
            if item.get("error"):
                stats["failures"] += 1
            elif (
                word
                and not item["numbers"]
                and not re.search("протокол", path.name, re.I)
            ):
                continue
            elif (
                not word
                and not item["evidence"]
                and not re.match(r"(?i)^(?:\d+|.*(?:рахун|акт\b|счет))", path.name)
            ):
                continue
            files.append(item)
        if not files:
            continue
        dates = {f: common([item["dates"][f] for item in files]) for f in fields}
        stats["warnings"] += sum(v["kind"] not in RELIABLE for v in dates.values())
        num = re.match(r"\d+", folder.name)
        rows.append(
            dict(
                id=key,
                archive=archive,
                path=relative,
                year=int(year),
                name=folder.name,
                number=num[0] if num else None,
                dates=dates,
                files=files,
            )
        )
    return dict(rows=sorted(rows, key=lambda r: r["path"]), stats=stats)


def main():
    out = Path(sys.argv[1]).resolve()
    minimum = minimum_year()
    old = {}
    if out.exists() and "--full" not in sys.argv:
        saved = json.loads(out.read_text(encoding="utf8"))
        if saved.get("parser") == VERSION:
            old = saved.get("cache", {})
    sources, cache = {}, {}
    for archive, var in ROOTS.items():
        if not os.environ.get(var, "").strip():
            continue
        root = Path(os.environ[var]).resolve()
        if out.is_relative_to(root) or not root.is_dir():
            raise ValueError(var + " unavailable or unsafe output path")
        if archive == "protocol":
            entries = sorted(
                [
                    parse(y.name, obj.name)
                    for y in year_directories(root, minimum)
                    for obj in directories(y)
                ],
                key=lambda r: r["path"],
            )
        sources[archive] = scan(root, archive, old, cache, minimum)
    json.dump(
        dict(
            version=1,
            minYear=minimum,
            parser=VERSION,
            entries=entries,
            sources=sources,
            cache=cache,
        ),
        sys.stdout,
        ensure_ascii=False,
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        sys.exit(
            "Scan aborted: "
            + type(error).__name__
            + ". Check MIN_ARCHIVE_YEAR, archive paths, permissions and parser dependencies."
        )
