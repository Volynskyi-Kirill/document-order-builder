"use client";
import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Search as Glass, Plus, Building2, ChevronDown } from "lucide-react";
import { api, type Choice } from "../lib/client";
import { objectMeta, objectTitle, type ObjectRef } from "../lib/order";
import { t } from "../config/text";

type FolderYears = { years: string[]; defaultYear: string };

export function Search({
  pick,
  customer,
}: {
  pick: (c: Choice) => void;
  customer?: ObjectRef;
}) {
  const [query, setQuery] = useState(""),
    [folderYears, setFolderYears] = useState<FolderYears>(),
    [selectedYear, setSelectedYear] = useState<string>(),
    [open, setOpen] = useState(false),
    [choices, setChoices] = useState<Choice[] | null>(null),
    [fail, setFailed] = useState(false);
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const openedScrollY = useRef<number | null>(null);
  const restoreScrollY = useRef<number | null>(null);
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
  useLayoutEffect(() => {
    if (open || restoreScrollY.current === null) return;
    const top = restoreScrollY.current;
    restoreScrollY.current = null;
    window.scrollTo(0, top);
  }, [open]);
  function closeSearch() {
    searchRef.current?.blur();
    triggerRef.current?.focus({ preventScroll: true });
    restoreScrollY.current = openedScrollY.current;
    openedScrollY.current = null;
    setQuery("");
    setOpen(false);
  }
  function toggleSearch() {
    if (open) {
      closeSearch();
      return;
    }
    openedScrollY.current = window.scrollY;
    triggerRef.current?.focus({ preventScroll: true });
    setFolderYears(undefined);
    setChoices(null);
    setFailed(false);
    setOpen(true);
  }
  function choose(c: Choice) {
    closeSearch();
    pick(c);
  }
  const customerName = customer?.name;
  const pickedMeta = customer?.name ? objectMeta(customer) : "";
  const trigger = (
    <button
      type="button"
      className={customerName === "" ? "customer-picker-trigger" : undefined}
      ref={triggerRef}
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      onClick={toggleSearch}
    >
      {customerName === undefined && <Plus aria-hidden />}
      {customerName === "" && <Building2 aria-hidden />}
      {customerName === undefined
        ? t.addObject
        : customerName
          ? t.clear
          : t.chooseObject}
      {customerName === "" && <ChevronDown aria-hidden />}
    </button>
  );
  return (
    <div className="customer-picker">
      {customer?.name ? (
        <div className="picked">
          <Building2 aria-hidden />
          <div>
            <small>{t.customer}</small>
            <b>{objectTitle(customer)}</b>
            {pickedMeta && <small className="object-meta">{pickedMeta}</small>}
          </div>
          {trigger}
        </div>
      ) : (
        <>
          {customerName === "" && (
            <span className="customer-picker-label">{t.customer}</span>
          )}
          {trigger}
        </>
      )}
      {open && (
        <div className="choices" id={panelId}>
          <label>
            {t.yearFilter}
            <select
              disabled={!folderYears}
              value={year}
              onChange={(e) => {
                const next = e.target.value;
                setSelectedYear(next);
                if (next !== year) setChoices(null);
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
          <div className="searchbox">
            <Glass size={18} aria-hidden />
            <input
              ref={searchRef}
              type="search"
              enterKeyHint="search"
              aria-label={t.find}
              placeholder={t.find}
              value={query}
              maxLength={400}
              onChange={(e) => {
                setQuery(e.target.value);
                setChoices(null);
              }}
            />
          </div>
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
              <button type="button" onClick={() => choose(c)}>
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
              type="button"
              onClick={() =>
                choose({
                  id: null,
                  source: null,
                  name: query.trim(),
                  object: query.trim(),
                  original: null,
                  year: "",
                  num: null,
                  protocols: null,
                })
              }
            >
              <Plus size={16} />
              {t.manual} «{query.trim()}»
            </button>
          )}
          <button type="button" onClick={closeSearch}>
            {t.cancel}
          </button>
        </div>
      )}
    </div>
  );
}
