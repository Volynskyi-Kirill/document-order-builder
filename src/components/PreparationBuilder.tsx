"use client";
import { useEffect, useState } from "react";
import { prep as p, t } from "../config/text";
import { api, seal, unseal } from "../lib/client";
import {
  changeYear,
  choose,
  newEntry,
  numberFor,
  line,
  ready,
  sourceLabel,
  relatedDates,
  type Entry,
  type Preparation,
  type Requirement,
} from "../lib/preparation";
import { Evidence } from "./PreparationContents";
import { Bulk, Dates, Year } from "./PreparationDates";
import { Sources } from "./PreparationSources";

export function PreparationBuilder({
  draftKey,
  initial,
  version,
  finish,
}: {
  draftKey: CryptoKey;
  initial?: Preparation;
  version?: number;
  finish: (id: string) => void;
}) {
  const [body, setBody] = useState<Preparation>(
    () =>
      initial ?? {
        id: crypto.randomUUID(),
        kind: "preparation",
        entries: [],
        year: new Date().getFullYear(),
        instructions: "",
      },
  );
  const [compact, collapse] = useState(false);
  const [loaded, load] = useState(false),
    [busy, saving] = useState(false),
    [error, fail] = useState("");
  const key = "bureau-preparation-" + (initial?.id ?? "new");
  useEffect(() => {
    let live = true;
    async function restore() {
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const saved = JSON.parse(await unseal(draftKey, raw));
          if (live && saved.version === version) setBody(saved.body);
        }
      } catch {
        if (live) fail(t.draftFail);
      } finally {
        if (live) load(true);
      }
    }
    void restore();
    return () => {
      live = false;
    };
  }, [key, draftKey, version]);
  useEffect(() => {
    if (!loaded || busy) return;
    let live = true;
    seal(draftKey, JSON.stringify({ body, version }))
      .then((x) => {
        if (live) localStorage.setItem(key, x);
      })
      .catch(() => {
        if (live) fail(t.draftFail);
      });
    return () => {
      live = false;
    };
  }, [body, loaded, key, draftKey, busy, version]);
  async function save() {
    saving(true);
    fail("");
    try {
      await api("save", { body, version: version ?? null });
      try {
        localStorage.removeItem(key);
      } catch {}
      finish(body.id);
    } catch (e) {
      fail((e as Error).message);
      saving(false);
    }
  }
  if (!loaded) return <p>{t.loading}</p>;
  const { entries, year } = body;
  const update = (entries: Entry[]) => setBody({ ...body, entries });
  const change = (e: Entry, r: Requirement) =>
    update(
      entries.map((x) =>
        x === e
          ? { ...e, items: e.items.map((i) => (i.field === r.field ? r : i)) }
          : x,
      ),
    );
  return (
    <fieldset disabled={busy} className="prep stack">
      <header>
        <p className="eyebrow">{initial ? t.edit : t.draft}</p>
        <h1>{p.preparation}</h1>
        <p>{p.hint}</p>
      </header>
      <label className="target">
        {p.target}
        <Year
          label={p.target}
          value={year}
          onChange={(v) => setBody(changeYear(body, v))}
        />
      </label>
      <Sources
        entries={entries}
        add={(source) =>
          setBody((b) => {
            if (b.entries.some((e) => e.source.id === source.id)) return b;
            const old = initial?.entries.find((e) => e.source.id === source.id);
            return {
              ...b,
              entries: [...b.entries, old ?? newEntry(source, b.year)],
            };
          })
        }
      />
      <Bulk entries={entries} year={year} update={update} />
      {entries.length > 1 && (
        <button aria-pressed={compact} onClick={() => collapse(!compact)}>
          {compact ? p.expand : p.compact}
        </button>
      )}
      {entries.map((e) => (
        <section className="panel" id={e.source.id} key={e.source.id}>
          <div className="spread">
            <h3>{sourceLabel(e.source)}</h3>
            <button onClick={() => update(entries.filter((x) => x !== e))}>
              {t.remove}
            </button>
          </div>
          {compact && entries.length > 1 ? (
            <>
              {e.items.map((r) => (
                <p key={r.id}>{line(e, r)}</p>
              ))}
              <button
                className="textbtn"
                onClick={() => {
                  collapse(false);
                  requestAnimationFrame(() =>
                    document.getElementById(e.source.id)?.scrollIntoView(),
                  );
                }}
              >
                {p.expand}
              </button>
            </>
          ) : (
            <>
              <Evidence source={e.source} />
              {e.items.map((r) => {
                const original = e.source.dates[r.field]!;
                return (
                  <Dates
                    key={r.id}
                    field={r.field}
                    year={year}
                    original={original}
                    number={numberFor(e.source, r.field)}
                    value={r.value}
                    related={relatedDates(entries, [e], r.field)}
                    change={(v) =>
                      change(
                        e,
                        choose(r, original, v === "restore" ? original : v),
                      )
                    }
                    confirmed={r.confirmed}
                    confirm={(confirmed) =>
                      change(e, { ...r, confirmed, suggested: false })
                    }
                  />
                );
              })}
            </>
          )}
        </section>
      ))}
      <label>
        {t.instructions}
        <textarea
          maxLength={6000}
          placeholder={p.note}
          value={body.instructions}
          onChange={(e) => setBody({ ...body, instructions: e.target.value })}
        />
      </label>
      {entries.some((e) => !e.items.every(ready)) && (
        <p role="alert">{p.blocked}</p>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        className="primary full"
        disabled={!entries.length}
        onClick={save}
      >
        {busy ? t.working : initial ? t.save : t.submit}
      </button>
    </fieldset>
  );
}
