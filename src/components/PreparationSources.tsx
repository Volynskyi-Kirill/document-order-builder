import { useEffect, useState, useRef } from "react";
import { prep as p, t } from "../config/text";
import { api } from "../lib/client";
import {
  format,
  known,
  type Selector,
  type Entry,
  type Listing,
  type Source,
} from "../lib/preparation";

import { Check, Building2 } from "lucide-react";
import { compareSources, sourceName } from "../lib/source-list";

export function Sources({
  entries,
  add,
  remove,
  selector,
  onSelect,
  pending,
  setPending,
}: {
  entries: Entry[];
  add: (s: Source) => void;
  remove: (id: string) => void;
  selector?: Selector;
  onSelect: (v: Selector) => void;
  pending: string[];
  setPending: (ids: string[]) => void;
}) {
  const [expanded, expand] = useState(true),
    [rows, setRows] = useState<Listing[]>(),
    [query, search] = useState(""),
    [error, fail] = useState("");
  const loading = useRef(new Map<string, symbol>());
  const open = expanded ? selector?.tab : undefined;
  const yearKey = open === "accounting" ? "accountingYear" : "protocolYear";
  const year = selector?.[yearKey];
  const entity = open === "accounting" ? selector?.entity : "";
  const count = entries.length + pending.length;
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
    .sort(compareSources);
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
    fail("");
    if (entries.some((e) => e.source.id === id)) {
      remove(id);
      return;
    }
    const requests = loading.current;
    if (requests.delete(id)) {
      setPending([...requests.keys()]);
      return;
    }
    if (selector && year !== selected)
      onSelect({ ...selector, [yearKey]: selected });
    const token = Symbol();
    requests.set(id, token);
    setPending([...requests.keys()]);
    try {
      const source = await api<Source>("source?id=" + id);
      if (requests.get(id) === token) add(source);
    } catch {
      if (requests.get(id) === token) fail(t.indexFail);
    } finally {
      if (requests.get(id) === token) {
        requests.delete(id);
        setPending([...requests.keys()]);
      }
    }
  }
  return (
    <div className="panel stack">
      <div className="twocol">
        {(["protocol", "accounting"] as const).map((mode) => (
          <button
            key={mode}
            aria-expanded={open === mode}
            aria-pressed={open === mode}
            onClick={() => {
              expand(mode !== open);
              onSelect({ entity: "", ...selector, tab: mode });
              search("");
              fail("");
            }}
          >
            {p[mode]}
          </button>
        ))}
      </div>
      {open && selector && (
        <>
          <div className="twocol">
            <label>
              {t.yearFilter}
              <select
                value={selected}
                onChange={(e) =>
                  onSelect({ ...selector, [yearKey]: e.target.value })
                }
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
                  onChange={(e) =>
                    onSelect({
                      ...selector,
                      entity: e.target.value as Selector["entity"],
                    })
                  }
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
                  {r.name}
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
            <b aria-live="polite">
              {t.selected} · {count}
            </b>
            <button onClick={() => expand(false)}>{p.close}</button>
          </div>
          {!rows && !error ? (
            t.loading
          ) : !results.length ? (
            p.none
          ) : (
            <div>
              {results.map((r) => {
                const date = (r.dates.invoice ?? r.dates.measurement)!;
                const picked =
                  pending.includes(r.id) ||
                  entries.some((e) => e.source.id === r.id);
                const folder = r.path.slice(0, -r.name.length - 1);
                const context = [
                  !selected && folder === String(r.year) && r.year,
                  open === "accounting" && !entity && p[r.archive],
                  folder !== String(r.year) && folder,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <button
                    key={r.id}
                    aria-pressed={picked}
                    title={r.path}
                    data-source={r.id}
                    className="source-result"
                    onClick={() => pick(r.id)}
                  >
                    {r.number ? (
                      <strong className="choice-number">
                        {t.number} {r.number}
                      </strong>
                    ) : (
                      <Building2 size={16} />
                    )}
                    <span>
                      {sourceName(r)}
                      {context && <small>{context}</small>}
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
                    </span>
                    {picked && <Check aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          )}
          <button onClick={() => expand(false)}>
            {p.close} ({count})
          </button>
        </>
      )}
    </div>
  );
}
