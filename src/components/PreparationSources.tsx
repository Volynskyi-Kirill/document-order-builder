import { useEffect, useState } from "react";
import { prep as p, t } from "../config/text";
import { api } from "../lib/client";
import {
  format,
  known,
  sourceLabel,
  type Entry,
  type Listing,
  type Source,
} from "../lib/preparation";

const order = new Intl.Collator("ru", { numeric: true });
export function Sources({
  entries,
  add,
}: {
  entries: Entry[];
  add: (s: Source) => void;
}) {
  const [open, setOpen] = useState<"protocol" | "accounting">(),
    [rows, setRows] = useState<Listing[]>(),
    [query, search] = useState(""),
    [year, setYear] = useState<string>(),
    [entity, setEntity] = useState(""),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    api<Listing[]>("sources")
      .then((rows) => {
        if (live) setRows(rows);
      })
      .catch(() => {
        if (live) fail(t.indexFail);
      });
    return () => {
      live = false;
    };
  }, [open]);
  const relevant =
    rows?.filter(
      (r) =>
        (open === "protocol") === (r.archive === "protocol") &&
        (!entity || r.archive === entity),
    ) ?? [];
  const years = [...new Set(relevant.map((r) => String(r.year)))]
    .sort()
    .reverse();
  const selected =
    year === "" || (year && years.includes(year)) ? year : (years[0] ?? "");
  const results = relevant
    .filter(
      (r) =>
        (!selected || String(r.year) === selected) &&
        [r.name, r.number, r.customer, r.path, ...r.aliases]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        b.year - a.year ||
        Number(!a.number) - Number(!b.number) ||
        order.compare(a.number ?? "", b.number ?? "") ||
        order.compare(a.path, b.path),
    );
  const linked =
    rows
      ?.filter(
        (r) => r.customer_id && entries.some((e) => e.source.id === r.id),
      )
      .map((r) => r.customer_id) ?? [];
  const associated = results.filter(
    (r) =>
      linked.includes(r.customer_id) &&
      !entries.some((e) => e.source.id === r.id),
  );
  const suggestions = [
    ...new Set(
      entries.flatMap(
        (e) => e.source.name.match(/[а-яіїєґ]{5,}/gi)?.slice(0, 1) ?? [],
      ),
    ),
  ];
  async function pick(id: string) {
    setBusy(true);
    try {
      add(await api<Source>("source?id=" + id));
      fail("");
    } catch {
      fail(t.indexFail);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="panel stack">
      <div className="twocol">
        {(["protocol", "accounting"] as const).map((mode) => (
          <button
            disabled={busy}
            key={mode}
            aria-expanded={open === mode}
            aria-pressed={open === mode}
            onClick={() => {
              setOpen(mode === open ? undefined : mode);
              search("");
              setYear(undefined);
              setEntity("");
              fail("");
            }}
          >
            {p[mode]}
          </button>
        ))}
      </div>
      {open && (
        <>
          <div className="twocol">
            <label>
              {t.yearFilter}
              <select
                value={selected}
                onChange={(e) => setYear(e.target.value)}
              >
                <option value="">{t.allYears}</option>
                {years.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </select>
            </label>
            {open === "accounting" && (
              <label>
                {p.entity}
                <select
                  value={entity}
                  onChange={(e) => setEntity(e.target.value)}
                >
                  <option value="">{p.all}</option>
                  <option value="fop">{p.fop}</option>
                  <option value="tov">{p.tov}</option>
                </select>
              </label>
            )}
          </div>
          <input
            type="search"
            placeholder={p.find}
            aria-label={p.find}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {associated.length > 0 && (
            <div className="chips">
              {p.linked}
              {associated.map((r) => (
                <button key={r.id} onClick={() => search(r.path)}>
                  {sourceLabel(r)}
                </button>
              ))}
            </div>
          )}
          {!!suggestions.length && (
            <div className="chips">
              {p.similar}
              {suggestions.map((v) => (
                <button key={v} onClick={() => search(v)}>
                  {v}
                </button>
              ))}
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="spread source-controls">
            <b>
              {t.selected} · {entries.length}
            </b>
            <button onClick={() => setOpen(undefined)}>{p.close}</button>
          </div>
          {!rows && !error ? (
            t.loading
          ) : !results.length ? (
            p.none
          ) : (
            <div>
              {results.map((r) => {
                const date = (r.dates.invoice ?? r.dates.measurement)!;
                const picked = entries.some((e) => e.source.id === r.id);
                return (
                  <button
                    key={r.id}
                    disabled={busy || picked}
                    className="source-result"
                    onClick={() => pick(r.id)}
                  >
                    <b>
                      {picked && "✓ "}
                      {sourceLabel(r)}
                    </b>
                    <small>
                      {r.customer &&
                        (linked.includes(r.customer_id)
                          ? p.linked + " · "
                          : "") +
                          r.customer +
                          " · "}
                      {format(date)} · {p.updated}{" "}
                      {new Date(r.extracted).toLocaleDateString("ru-RU")}
                    </small>
                    {(r.stale ||
                      Object.values(r.dates).some((v) => !known(v))) && (
                      <small>⚠ {r.stale ? p.stale : p.warning}</small>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          <button onClick={() => setOpen(undefined)}>
            {p.close} ({entries.length})
          </button>
        </>
      )}
    </div>
  );
}
