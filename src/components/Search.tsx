"use client";
import { Fragment, useEffect, useState } from "react";
import { Search as Glass, Plus, Building2 } from "lucide-react";
import { api, type Choice } from "../lib/client";
import { t } from "../config/text";

type FolderYears = { years: string[]; defaultYear: string };

export function Search({
  pick,
  label,
}: {
  pick: (c: Choice) => void;
  label: string;
}) {
  const [query, setQuery] = useState(""),
    [folderYears, setFolderYears] = useState<FolderYears>(),
    [selectedYear, setSelectedYear] = useState<string>(),
    [open, setOpen] = useState(false),
    [choices, setChoices] = useState<Choice[] | null>(null),
    [fail, setFailed] = useState(false);
  const year =
    selectedYear !== undefined &&
    (selectedYear === "" || folderYears?.years.includes(selectedYear))
      ? selectedYear
      : (folderYears?.defaultYear ?? "");

  useEffect(() => {
    if (!open) return;
    let live = true;
    api<FolderYears>("search-years")
      .then((options) => {
        if (live) setFolderYears(options);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [open]);
  useEffect(() => {
    if (!open || !folderYears) return;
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
              setChoices(null);
            }
          }),
      query ? 140 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, year, open, folderYears]);
  function openSearch() {
    if (open) return;
    setFolderYears(undefined);
    setChoices(null);
    setFailed(false);
    setOpen(true);
  }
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
            onFocus={openSearch}
            onChange={(e) => {
              setQuery(e.target.value);
              setChoices(null);
            }}
          />
        </span>
      </label>
      {open && (
        <div className="choices">
          <label>
            {t.yearFilter}
            <select
              disabled={!folderYears}
              value={year}
              onChange={(e) => {
                setSelectedYear(e.target.value);
                setChoices(null);
              }}
            >
              <option value="">
                {folderYears || fail ? t.allYears : t.loading}
              </option>
              {folderYears?.years.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          {fail && <p>{t.indexFail}</p>}
          {choices && (
            <p className="choice-count" role="status">
              {t.objectMatches}:{" "}
              {choices.filter((choice) => choice.source).length}
            </p>
          )}
          {choices?.map((c, index) => (
            <Fragment key={c.source || c.id}>
              {!year && choices[index - 1]?.year !== c.year && (
                <h3 className="choice-year">{c.year || t.manualLabel}</h3>
              )}
              <button onClick={() => choose(c)}>
                {c.num ? (
                  <strong className="choice-number">
                    {t.number} {c.num}
                  </strong>
                ) : (
                  <Building2 size={16} />
                )}
                <span>
                  {c.object}
                  <small>
                    {[c.name !== c.object && c.name, c.original]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
              </button>
            </Fragment>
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
