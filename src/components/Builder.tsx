"use client";
import { useEffect, useState } from "react";
import {
  SlidersHorizontal,
  BookOpen,
  Mail,
  Plus,
  Check,
  Package,
  Files,
  Folder,
  Sheet,
  FileText,
  FilePenLine,
  ChevronRight,
  Layers,
  Building2,
  Send,
} from "lucide-react";
import {
  MIN_DOCUMENT_YEAR,
  catalog,
  docIds,
  formats,
  groups,
  presets,
  recipients,
  stamps,
} from "../config/catalog";
import { t } from "../config/text";
import {
  summary,
  blank,
  newEmail,
  select,
  bodySchema,
  type Body,
  type Email,
} from "../lib/order";
import { api, seal, unseal, type Choice } from "../lib/client";
import { Contents } from "./Contents";
import { Search } from "./Search";
type Props = {
  draftKey: CryptoKey;
  initial?: Body;
  version?: number;
  finish: (id: string) => void;
};
const icons = {
  package: Package,
  files: Files,
  folder: Folder,
  sheet: Sheet,
  file: FileText,
  contract: FilePenLine,
};
export function Builder({ draftKey, initial, version, finish }: Props) {
  const currentYear = new Date().getFullYear();
  const maxDocumentYear = currentYear + 1;
  const [b, setBody] = useState<Body>(() => initial || blank()),
    [copied, setCopied] = useState(false),
    [ready, setReady] = useState(false),
    [selectedYear, setYear] = useState(currentYear),
    [email, setEmail] = useState(0),
    [obj, setObject] = useState<string | null>(null),
    [changingCustomer, setChangingCustomer] = useState(false),
    [adding, setAddingObject] = useState(false),
    [custom, setCustomName] = useState(""),
    [note, setCustomNote] = useState(""),
    [busy, setSaving] = useState(false),
    [err, setError] = useState("");
  const year =
    Number.isInteger(selectedYear) &&
    selectedYear >= MIN_DOCUMENT_YEAR &&
    selectedYear <= maxDocumentYear
      ? selectedYear
      : currentYear;
  const key = "bureau-draft-" + (initial?.id || "new"),
    active = b.emails[email] || b.emails[0],
    count = b.emails.reduce((sum, e) => sum + e.items.length, 0);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const saved = JSON.parse(await unseal(draftKey, raw));
          if (live && saved.version === (version ?? null)) {
            setBody(saved.body);
            setYear(saved.year);
            setEmail(saved.email);
            setObject(saved.obj);
          }
        }
      } catch {
        if (live) setError(t.draftFail);
      } finally {
        if (live) setReady(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [key, draftKey, version]);
  useEffect(() => {
    if (!ready || busy) return;
    let live = true;
    seal(
      draftKey,
      JSON.stringify({ body: b, year, email, obj, version: version ?? null }),
    )
      .then((x) => {
        if (live) localStorage.setItem(key, x);
      })
      .catch(() => {
        if (live) setError(t.draftFail);
      });
    return () => {
      live = false;
    };
  }, [ready, b, year, email, obj, key, draftKey, busy, version]);
  function change(id: string, patch: Partial<Email>) {
    setBody((x) => ({
      ...x,
      emails: x.emails.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  }
  function customer(c: Choice) {
    const object = {
      id: crypto.randomUUID(),
      source: c.source,
      name: c.object,
    };
    const previous = b.objects.find(
      (entry) => b.customer.source && entry.source === b.customer.source,
    );
    const objects = b.objects.filter((entry) => entry.id !== previous?.id);
    const selected = c.source
      ? objects.find((entry) => entry.source === c.source) || object
      : null;
    if (selected && !objects.includes(selected)) objects.push(selected);
    // Keep an explicitly selected object if it already has requested documents.
    if (
      previous &&
      b.emails.some((email) =>
        email.items.some((item) => item.objectId === previous.id),
      ) &&
      !objects.some((entry) => entry.id === previous.id)
    )
      objects.push(previous);
    setBody({
      ...b,
      customer: {
        id: c.id || crypto.randomUUID(),
        name: c.name,
        source: c.source,
      },
      objects,
    });
    setObject(selected?.id ?? null);
    setChangingCustomer(false);
  }
  function addObject(c: Choice) {
    const existing = b.objects.find((o) =>
      c.source ? o.source === c.source : o.name === c.object,
    );
    const o = existing || {
      id: crypto.randomUUID(),
      source: c.source,
      name: c.object,
    };
    if (!existing) setBody({ ...b, objects: [...b.objects, o] });
    setObject(o.id);
    setAddingObject(false);
  }
  async function submit() {
    if (!bodySchema.safeParse(b).success) {
      setError(t.invalid);
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api("save", { body: b, version: version ?? null });
      localStorage.removeItem(key);
      finish(b.id);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }
  if (!ready) return <p>{t.loading}</p>;
  return (
    <>
      <header className="pagehead">
        <div>
          <p className="eyebrow">{t.private}</p>
          <h1>{initial ? t.edit : t.newOrder}</h1>
          <p>{t.builderHint}</p>
        </div>
        <span className="draft">
          <i />
          {t.draft}
        </span>
      </header>
      <div className="layout">
        <div className="stack">
          <section className="panel">
            <h2>
              <SlidersHorizontal />
              {t.setup}
            </h2>
            {b.customer.name && !changingCustomer ? (
              <div className="picked">
                <Building2 />
                <div>
                  <small>{t.customer}</small>
                  <b>{b.customer.name}</b>
                </div>
                <button onClick={() => setChangingCustomer(true)}>
                  {t.clear}
                </button>
              </div>
            ) : (
              <Search pick={customer} label={t.customer} />
            )}
            <div className="twocol fields">
              <label>
                {t.recipient}
                <select
                  value={active.recipient}
                  onChange={(e) =>
                    change(active.id, {
                      recipient: e.target.value as Email["recipient"],
                    })
                  }
                >
                  {Object.entries(recipients).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t.year}
                <select
                  aria-label={t.year}
                  value={year}
                  onChange={(event) => setYear(Number(event.target.value))}
                >
                  {Array.from(
                    { length: maxDocumentYear - MIN_DOCUMENT_YEAR + 1 },
                    (_, index) => maxDocumentYear - index,
                  ).map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {active.recipient === "other" && (
              <label>
                {t.recipientName}
                <input
                  value={active.to}
                  maxLength={400}
                  onChange={(e) => change(active.id, { to: e.target.value })}
                />
              </label>
            )}
            <details className="advanced">
              <summary>{t.objects}</summary>
              <div className="chips">
                {b.emails.map((e, n) => (
                  <button
                    className={n === email ? "on" : ""}
                    key={e.id}
                    onClick={() => setEmail(n)}
                  >
                    {t.email} {n + 1}
                  </button>
                ))}
                <button
                  onClick={() => {
                    setBody({ ...b, emails: [...b.emails, newEmail()] });
                    setEmail(b.emails.length);
                  }}
                >
                  <Plus />
                  {t.addEmail}
                </button>
                {b.emails.length > 1 && !active.items.length && (
                  <button
                    onClick={() => {
                      setBody({
                        ...b,
                        emails: b.emails.filter((e) => e.id !== active.id),
                      });
                      setEmail(0);
                    }}
                  >
                    {t.remove}
                  </button>
                )}
              </div>
              <button onClick={() => setAddingObject(!adding)}>
                <Plus />
                {t.addObject}
              </button>
              {adding && <Search pick={addObject} label={t.object} />}
            </details>
            {b.objects.length > 0 && (
              <label>
                {t.scope}
                <select
                  value={obj || ""}
                  onChange={(e) => setObject(e.target.value || null)}
                >
                  <option value="">{t.shared}</option>
                  {b.objects.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {b.emails.length > 1 && (
              <b>
                {t.email} {email + 1} · {recipients[active.recipient]}
              </b>
            )}
          </section>
          <section className="panel">
            <h2>
              <Layers />
              {t.presets}
            </h2>
            <div className="chips presets">
              {presets.map((p) => {
                const Icon = icons[p.icon as keyof typeof icons];
                return (
                  <button
                    key={p.name}
                    title={p.ids.map((id) => catalog[id].name).join(", ")}
                    onClick={() =>
                      change(active.id, {
                        items: select(active.items, p.ids, year, obj),
                      })
                    }
                  >
                    <Icon />
                    {p.name}
                  </button>
                );
              })}
            </div>
          </section>
          <section className="panel">
            <h2>
              <BookOpen />
              {t.catalog}
            </h2>
            {(["protocol", "account", "contract"] as const).map((g) => (
              <div className="group" key={g}>
                <h3>{groups[g]}</h3>
                <div className="twocol">
                  {docIds
                    .filter(
                      (id) => catalog[id].group === g && catalog[id].available,
                    )
                    .sort((a, b) => catalog[a].order - catalog[b].order)
                    .map((id) => {
                      const d = catalog[id],
                        selected = active.items.some(
                          (i) =>
                            i.type === id &&
                            i.year === year &&
                            i.objectId === obj,
                        ),
                        Icon = icons[d.icon];
                      return (
                        <button
                          key={id}
                          title={d.description}
                          className={"doc " + (selected ? "on" : "")}
                          aria-pressed={selected}
                          onClick={() =>
                            change(active.id, {
                              items: select(
                                active.items,
                                [id],
                                year,
                                obj,
                                true,
                              ),
                            })
                          }
                        >
                          <span className="docTop">
                            <span className={"fileicon " + d.format}>
                              <Icon />
                            </span>
                            {selected ? (
                              <Check size={17} />
                            ) : (
                              <Plus size={16} />
                            )}
                          </span>
                          <b>{d.name}</b>
                          <small>
                            {[formats[d.format], d.stamp && stamps[d.stamp]]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </button>
                      );
                    })}
                </div>
              </div>
            ))}
            <details className="advanced">
              <summary>
                {groups.custom} · {t.custom}
              </summary>
              <label>
                {t.name}
                <input
                  maxLength={400}
                  value={custom}
                  onChange={(e) => setCustomName(e.target.value)}
                />
              </label>
              <label>
                {t.note}
                <textarea
                  maxLength={2000}
                  value={note}
                  onChange={(e) => setCustomNote(e.target.value)}
                />
              </label>
              <button
                disabled={!custom.trim()}
                onClick={() => {
                  if (
                    !active.items.some(
                      (i) =>
                        !i.type &&
                        i.custom.toLowerCase() ===
                          custom.trim().toLowerCase() &&
                        i.year === year &&
                        i.objectId === obj,
                    )
                  )
                    change(active.id, {
                      items: [
                        ...active.items,
                        {
                          id: crypto.randomUUID(),
                          type: null,
                          custom: custom.trim(),
                          year,
                          objectId: obj,
                          note,
                        },
                      ],
                    });
                  setCustomName("");
                  setCustomNote("");
                }}
              >
                <Plus />
                {t.add}
              </button>
            </details>
            <details className="advanced">
              <summary>{t.details}</summary>
              {docIds.map((id) => (
                <p key={id}>
                  <b>{catalog[id].name}</b> · {catalog[id].description}
                </p>
              ))}
            </details>
          </section>
        </div>
        <aside className="panel review">
          <h2>
            <Mail />
            {t.content}
            <span className="badge">{count}</span>
          </h2>
          <Contents
            body={b}
            remove={(id, item) =>
              change(id, {
                items: b.emails
                  .find((e) => e.id === id)!
                  .items.filter((i) => i.id !== item),
              })
            }
            note={(id, item, value) =>
              change(id, {
                items: b.emails
                  .find((e) => e.id === id)!
                  .items.map((i) =>
                    i.id === item ? { ...i, note: value } : i,
                  ),
              })
            }
          />
          <label>
            {t.instructions}
            <textarea
              maxLength={6000}
              placeholder={t.optional}
              value={b.instructions}
              onChange={(e) => setBody({ ...b, instructions: e.target.value })}
            />
          </label>
          {err && <p role="alert">{err}</p>}
          <button className="primary full" disabled={busy} onClick={submit}>
            <Send />
            {busy ? t.working : initial ? t.save : t.submit}
            <ChevronRight />
          </button>
          <button
            className="full"
            disabled={!count}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(summary(b));
                setCopied(true);
              } catch {
                setError(t.error);
              }
            }}
          >
            {copied ? t.copied : t.copy}
          </button>
        </aside>
      </div>
    </>
  );
}
