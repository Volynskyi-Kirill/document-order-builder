import { useState } from "react";
import { MIN_DOCUMENT_YEAR } from "../config/catalog";
import { prep as p, t } from "../config/text";
import {
  apply,
  equal,
  fields,
  format,
  full,
  known,
  relatedDates,
  sourceLabel,
  suggestions,
  today,
  type Entry,
  type Field,
  type Value,
} from "../lib/preparation";

export function Year({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (year: number) => void;
  label: string;
}) {
  const max = new Date().getFullYear() + 1;
  const years = new Set([
    value,
    ...Array.from({ length: max - MIN_DOCUMENT_YEAR + 1 }, (_, i) => max - i),
  ]);
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {[...years]
        .sort((a, b) => b - a)
        .map((y) => (
          <option key={y}>{y}</option>
        ))}
    </select>
  );
}
type Choice = Value | "restore";
export function Dates({
  field,
  original,
  value,
  year,
  change,
  related = [],
  confirmed,
  confirm,
  number,
  bulk = false,
}: {
  field: Field;
  original?: Value;
  value: Choice;
  year: number;
  change: (v: Choice) => void;
  related?: [string, string][];
  confirmed: boolean;
  confirm: (v: boolean) => void;
  number?: string;
  bulk?: boolean;
}) {
  const actual = value === "restore" ? original : value;
  const date = actual?.kind === "FULL" ? actual.value : "";
  const restore =
    value === "restore" || !!(original && actual && equal(original, actual));
  const act = field === "act";
  const chips = suggestions(original, year, related);
  const showDates = !act || !actual || !known(actual) || !!date;
  return (
    <section className="datefield" data-field={field}>
      <h3>
        {p[field]} {number && "№" + number}
      </h3>
      {field === "contract" && (
        <small>{number || bulk ? p.keepNumber : p.checkNumber}</small>
      )}
      {act && (
        <div className="chips">
          {(["FULL", "YEAR_ONLY", "BLANK"] as const).map((mode) => (
            <button
              key={mode}
              aria-pressed={actual?.kind === mode}
              onClick={() =>
                change(
                  mode === "FULL"
                    ? full(date || today())
                    : mode === "YEAR_ONLY"
                      ? {
                          kind: mode,
                          year: actual?.kind === mode ? actual.year : year,
                        }
                      : { kind: mode },
                )
              }
            >
              {p[mode]}
            </button>
          ))}
        </div>
      )}
      <div className="compare">
        <div>
          <small>{p.before}</small>
          <b>{original ? format(original) : p.mixed}</b>
        </div>
        <b>→</b>
        <div>
          <small>
            {p.after} {date && format(full(date)).split(", ")[1]}
          </small>
          {act && actual?.kind === "YEAR_ONLY" ? (
            <Year
              label={p.act}
              value={actual.year}
              onChange={(year) => change({ kind: "YEAR_ONLY", year })}
            />
          ) : act && actual?.kind === "BLANK" ? (
            <b>{p.BLANK}</b>
          ) : (
            <>
              {!date && (
                <b>
                  {actual
                    ? known(actual)
                      ? format(actual)
                      : p.unresolved
                    : p.preserve}
                </b>
              )}
              <input
                type="date"
                aria-label={p[field]}
                value={date}
                min="0001-01-01"
                max="9999-12-31"
                onChange={(e) =>
                  change(
                    e.target.value ? full(e.target.value) : { kind: "MISSING" },
                  )
                }
              />
            </>
          )}
        </div>
      </div>
      {act && actual && known(actual) && (
        <p className="sample">
          {p.actPreview} {number && "№ " + number} {p.from}{" "}
          {actual.kind === "BLANK" ? "____________" : format(actual, false)}
        </p>
      )}
      <div className="chips">
        {showDates &&
          chips.map(([d, label]) => (
            <button
              key={d}
              aria-pressed={date === d}
              onClick={() => change(full(d))}
            >
              {format(full(d), false)} · {label}
            </button>
          ))}
        {(original?.kind !== "FULL" || !showDates) && (
          <button aria-pressed={restore} onClick={() => change("restore")}>
            {original?.kind === "FULL" ? format(original, false) + " · " : ""}
            {p.preserve}
          </button>
        )}
        {(!original || !known(original) || field === "measurement") && (
          <button onClick={() => change({ kind: "MISSING" })}>
            {p.unresolved}
          </button>
        )}
      </div>
      {field === "measurement" && (
        <>
          {date && !confirmed && <small>{p.proposal}</small>}
          <label className="pick">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={!date}
              onChange={(e) => confirm(e.target.checked)}
            />
            {p.confirm}
          </label>
        </>
      )}
    </section>
  );
}

export function Bulk({
  entries,
  year,
  update,
}: {
  entries: Entry[];
  year: number;
  update: (transform: (entries: Entry[]) => Entry[]) => void;
}) {
  const available = fields.filter(
    (f) => entries.filter((e) => e.items.some((r) => r.field === f)).length > 1,
  );
  const [selected, setSelected] = useState<Field>();
  const field =
    selected && available.includes(selected) ? selected : available[0];
  if (!field) return null;
  return (
    <details className="panel">
      <summary>{p.bulk}</summary>
      <label>
        {p.field}
        <select
          value={field}
          onChange={(e) => setSelected(e.target.value as Field)}
        >
          {available.map((f) => (
            <option key={f} value={f}>
              {p[f]}
            </option>
          ))}
        </select>
      </label>
      <Group key={field} {...{ entries, year, update, field }} />
    </details>
  );
}
function Group({
  field,
  entries,
  year,
  update,
}: {
  field: Field;
  entries: Entry[];
  year: number;
  update: (transform: (entries: Entry[]) => Entry[]) => void;
}) {
  const [ids, setIds] = useState<string[]>([]),
    [value, setValue] = useState<Choice>("restore"),
    [confirmed, confirm] = useState(false),
    [applied, setApplied] = useState(false);
  const groups = new Map<string, Entry[]>();
  const relevant = entries.filter((e) => e.source.dates[field]);
  for (const e of relevant) {
    const key = format(e.source.dates[field]!);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const chosen = relevant.filter((e) => ids.includes(e.source.id));
  const first = chosen[0]?.source.dates[field];
  const original =
    first && chosen.every((e) => equal(first, e.source.dates[field]!))
      ? first
      : undefined;
  function select(ids: string[]) {
    setIds(ids);
    setValue("restore");
    confirm(false);
    setApplied(false);
  }
  function change(v: Choice) {
    setValue(v);
    confirm(false);
    setApplied(false);
  }
  return (
    <>
      <div className="chips">
        <button onClick={() => select(relevant.map((e) => e.source.id))}>
          {p.selectAll}
        </button>
        <button onClick={() => select([])}>{p.clear}</button>
      </div>
      {[...groups].map(([key, group]) => (
        <section key={key}>
          <div className="chips">
            <b>
              {key} ({group.length})
            </b>
            <button onClick={() => select(group.map((e) => e.source.id))}>
              {p.group}
            </button>
          </div>
          {group.map((e) => {
            const id = e.source.id,
              checked = ids.includes(id);
            return (
              <label className="pick" key={id}>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    select(checked ? ids.filter((x) => x !== id) : [...ids, id])
                  }
                />
                <span>
                  {sourceLabel(e.source)}
                  <br />
                  {key} →{" "}
                  {format(e.items.find((r) => r.field === field)!.value)}
                </span>
              </label>
            );
          })}
        </section>
      ))}
      <b>
        {t.selected} · {chosen.length}
      </b>
      {chosen.length > 0 && (
        <>
          <Dates
            bulk
            related={relatedDates(entries, chosen, field)}
            {...{ field, original, value, year, change, confirmed, confirm }}
          />
          <button
            className="primary full"
            onClick={() => {
              update((current) => apply(current, ids, field, value, confirmed));
              setApplied(true);
            }}
          >
            {p.apply} ({chosen.length})
          </button>
          {applied && (
            <p role="status">
              {t.done} · {chosen.length}
            </p>
          )}
        </>
      )}
    </>
  );
}
