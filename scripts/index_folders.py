"""Read immediate year/customer directories and export their metadata."""
import argparse
import hashlib
import json
import os
import re
import stat
import sys
import tempfile
from pathlib import Path


def parse(year, original):
    path = f"{year}/{original}"
    warnings = []
    text = original.strip()
    annotation = re.search(r"\s*(\([^()]*\))$", text)
    if annotation:
        text = text[:annotation.start()].rstrip()
    leading = re.match(r"^(\d+)\s+", text)
    if leading:
        text = text[leading.end():]
    else:
        warnings.append("Нет номера объекта")
    trailing = re.search(r"\s+(\d+)(?:\s*[-–—]\s*(\d+))?$", text)
    first = last = count = None
    if trailing:
        first = int(trailing[1])
        last = int(trailing[2] or trailing[1])
        text = text[:trailing.start()].strip()
        if last >= first:
            count = last - first + 1
        else:
            warnings.append("Обратный диапазон")
    else:
        warnings.append("Нет номера протокола")
    return dict(id=hashlib.sha256(path.encode()).hexdigest(), year=int(year),
                original=original, objectNumber=leading[1] if leading else None,
                displayName=text or original, first=first, last=last, count=count,
                path=path, warnings=warnings, annotation=annotation[1] if annotation else None)


def directories(path):
    for entry in path.iterdir():
        info = entry.lstat()
        attrs = getattr(info, "st_file_attributes", 0)
        if (not entry.name.startswith(".") and stat.S_ISDIR(info.st_mode)
            and not attrs & (stat.FILE_ATTRIBUTE_HIDDEN | stat.FILE_ATTRIBUTE_SYSTEM | stat.FILE_ATTRIBUTE_REPARSE_POINT)):
            yield entry


def minimum_year():
    value = os.environ.get("MIN_ARCHIVE_YEAR", "2024").strip()
    if not re.fullmatch(r"[1-9][0-9]{3}", value):
        raise ValueError("MIN_ARCHIVE_YEAR must be a four-digit year")
    return int(value)


def year_directories(root, minimum):
    for folder in directories(root):
        if re.fullmatch(r"[0-9]{4}", folder.name) and int(folder.name) >= minimum:
            yield folder


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--out", type=Path, default=Path("private/customer-index.json"))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--stdout", action="store_true", help="Write only the fresh JSON snapshot")
    args = parser.parse_args()
    if args.out.resolve().is_relative_to(args.root.resolve()):
        parser.error("Choose an output path outside the source archive")
    rows = [parse(y.name, obj.name) for y in year_directories(args.root, minimum_year())
            for obj in directories(y)]
    rows.sort(key=lambda r: r["path"])
    snapshot = dict(version=1, entries=rows)
    if args.stdout:
        json.dump(snapshot, sys.stdout, ensure_ascii=False, indent=2)
        return
    previous = json.loads(args.out.read_text(encoding="utf-8"))["entries"] if args.out.exists() else []
    old = {r["id"]: r for r in previous}
    new = {r["id"]: r for r in rows}
    print(f"Added {len(new.keys()-old.keys())}, changed {sum(new[k]!=old[k] for k in new.keys() & old.keys())}, missing {len(old.keys()-new.keys())}")
    for row in rows:
        if row["warnings"]:
            print(row["path"], ", ".join(row["warnings"]))
    if not args.dry_run:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=args.out.parent, delete=False) as f:
            json.dump(snapshot, f, ensure_ascii=False, indent=2)
        os.replace(f.name, args.out)


if __name__ == "__main__":
    main()
