"use client";
import { useEffect, useState } from "react";
import { Search as Glass, Plus, Building2 } from "lucide-react";
import { api, type Choice } from "../lib/client";
import { t } from "../config/text";
export function Search({
  pick,
  label,
}: {
  pick: (c: Choice) => void;
  label: string;
}) {
  const [query, setQuery] = useState(""),
    [year, setYear] = useState(""),
    [open, setOpen] = useState(false),
    [choices, setChoices] = useState<Choice[]>([]),
    [fail, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const timer = setTimeout(
      () =>
        api<Choice[]>("search?" + new URLSearchParams({ q: query, year }))
          .then((x) => {
            if (live) {
              setChoices(x);
              setFailed(false);
            }
          })
          .catch(() => {
            if (live) {
              setFailed(true);
              setChoices([]);
            }
          }),
      140,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, year, open]);
  function choose(c: Choice) {
    pick(c);
    setQuery("");
    setOpen(false);
  }
  return (
    <div>
      <label>
        {label}
        <span className="searchbox">
          <Glass size={18} />
          <input
            placeholder={t.find}
            value={query}
            maxLength={400}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setChoices([]);
            }}
          />
        </span>
      </label>
      {open && (
        <div className="choices">
          <label>
            {t.yearFilter}
            <input
              type="number"
              placeholder={t.allYears}
              value={year}
              onChange={(e) => setYear(e.target.value)}
            />
          </label>
          {fail && <p>{t.indexFail}</p>}
          {choices.map((c) => (
            <button key={c.source || c.id} onClick={() => choose(c)}>
              <Building2 size={16} />
              <span>
                {c.name}
                <small>
                  {[c.year, c.original].filter(Boolean).join(" · ")}
                </small>
              </span>
            </button>
          ))}
          {query.trim() && (
            <button
              onClick={() =>
                choose({
                  id: null,
                  source: null,
                  name: query.trim(),
                  object: query.trim(),
                  original: null,
                  year: "",
                  num: null,
                })
              }
            >
              <Plus size={16} />
              {t.manual} «{query.trim()}»
            </button>
          )}
          <button onClick={() => setOpen(false)}>{t.cancel}</button>
        </div>
      )}
    </div>
  );
}
