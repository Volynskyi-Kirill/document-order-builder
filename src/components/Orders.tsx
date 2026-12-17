"use client";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Copy,
  Mail,
  Pencil,
  ClipboardList,
  Trash2,
} from "lucide-react";
import { api, ApiError } from "../lib/client";
import {
  summary,
  label,
  recipient,
  objectMeta,
  objectTitle,
  type RecordView as View,
  type Role,
  type OrderBody,
} from "../lib/order";
import { statuses } from "../config/catalog";
import { ready, prepSummary, sourceLabel } from "../lib/preparation";
import { PreparationContents } from "./PreparationContents";
import { prep as p, t } from "../config/text";
import { Contents } from "./Contents";
type RecordView = View<OrderBody>;
const describe = (body: OrderBody) =>
  "entries" in body ? prepSummary(body) : summary(body);
const date = (v: string) =>
  new Date(v).toLocaleString("ru-RU", {
    dateStyle: "medium",
    timeStyle: "short",
  });
export function History({ open }: { open: (id: string) => void }) {
  const [rows, setRows] = useState<RecordView[]>([]),
    [type, setType] = useState(""),
    [pages, setPages] = useState(1),
    [more, setMore] = useState(false),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    async function refresh() {
      try {
        const lists = await Promise.all(
          Array.from({ length: pages }, (_, i) =>
            api<RecordView[]>("orders?type=" + type + "&offset=" + 25 * i),
          ),
        );
        if (live) {
          setRows([...new Map(lists.flat().map((r) => [r.id, r])).values()]);
          setMore(lists.at(-1)?.length === 25);
          setError("");
        }
      } catch (e) {
        if (live) setError((e as Error).message);
      } finally {
        if (live) setLoading(false);
      }
    }
    void refresh();
    const timer = setInterval(refresh, 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [pages, type]);
  return (
    <>
      <header className="pagehead">
        <div>
          <p className="eyebrow">{t.private}</p>
          <h1>{t.orders}</h1>
          <p>{t.historyHint}</p>
        </div>
      </header>
      <div className="chips filters">
        {(["all", "preparation", "delivery"] as const).map((v) => (
          <button
            key={v}
            aria-pressed={(type || "all") === v}
            onClick={() => {
              setType(v === "all" ? "" : v);
              setPages(1);
              setLoading(true);
            }}
            disabled={(type || "all") === v}
          >
            {p[v]}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {loading ? (
        t.loading
      ) : !rows.length ? (
        <div className="panel empty">
          <ClipboardList />
          {t.none}
        </div>
      ) : (
        <div className="stack">
          {rows.map((r) => {
            const customerMeta =
              "emails" in r.body ? objectMeta(r.body.customer) : "";
            return (
              <button
                className="panel orderrow"
                key={r.id}
                onClick={() => open(r.id)}
              >
                <div className="spread">
                  <small>
                    {"entries" in r.body ? p.preparation : p.delivery} ·{" "}
                    {t.order} № {r.number} · {date(r.created)}
                  </small>
                  <span className="draft">{statuses[r.status]}</span>
                </div>
                {"entries" in r.body ? (
                  <>
                    <h2>
                      {sourceLabel(r.body.entries[0].source)}
                      <ChevronRight />
                    </h2>
                    <p>
                      {p.sources} × {r.body.entries.length} · {r.body.year}
                    </p>
                  </>
                ) : (
                  <>
                    <h2>
                      <span>{objectTitle(r.body.customer)}</span>
                      <ChevronRight />
                    </h2>
                    {customerMeta && (
                      <small className="object-meta">{customerMeta}</small>
                    )}
                    <p>
                      {t.email} × {r.body.emails.length} ·{" "}
                      {r.body.emails.map(recipient).join(", ")}
                    </p>
                    <small>
                      {r.body.emails
                        .flatMap((e) =>
                          e.items.map((i) => label(i) + " (" + i.year + ")"),
                        )
                        .join(" • ")}
                    </small>
                  </>
                )}
              </button>
            );
          })}
        </div>
      )}
      {more && <button onClick={() => setPages(pages + 1)}>{t.more}</button>}
    </>
  );
}
export function Detail({
  id,
  role,
  edit,
  back,
  message,
}: {
  id: string;
  role: Role;
  edit: (b: OrderBody, v: number) => void;
  back: () => void;
  message: string;
}) {
  const [r, setRecord] = useState<RecordView | null>(null),
    [err, setError] = useState(""),
    [busy, setSaving] = useState(false),
    [msg, setMessage] = useState(message),
    [note, setNote] = useState(""),
    [dirty, setDirty] = useState(false);
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const row = await api<RecordView>("order?id=" + id);
        if (live && !dirty) {
          setRecord(row);
          setNote(row.internal_note || "");
        }
      } catch (e) {
        if (!live) return;
        if (e instanceof ApiError && e.status === 404) {
          setRecord(null);
          setError(t.orderMissing);
        } else if (!dirty) {
          setError((e as Error).message);
        }
      }
    }
    if (!dirty && !busy) void load();
    const timer = setInterval(() => {
      if (!busy) void load();
    }, 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [id, dirty, busy]);
  async function work(patch: Partial<RecordView>) {
    if (!r || busy) return;
    setSaving(true);
    setError("");
    try {
      await api("work", {
        id,
        version: r.version,
        status: r.status,
        completed: r.completed,
        internal_note: note,
        ...patch,
      });
      setRecord({
        ...r,
        ...patch,
        internal_note: note,
        version: r.version + 1,
      });
      setDirty(false);
      setMessage(t.saved);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  async function removeOrder() {
    if (busy || !window.confirm(t.deleteOrderConfirm)) return;
    setSaving(true);
    setError("");
    try {
      await api("delete-order", { id });
      back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  if (!r) return <p role={err ? "alert" : undefined}>{err || t.loading}</p>;
  const customerMeta = "emails" in r.body ? objectMeta(r.body.customer) : "";
  const blocked =
    "entries" in r.body && r.body.entries.some((e) => !e.items.every(ready));
  const toggle =
    role === "executor"
      ? (item: string) =>
          work({
            completed: r.completed.includes(item)
              ? r.completed.filter((i) => i !== item)
              : [...r.completed, item],
          })
      : undefined;
  return (
    <>
      <button className="textbtn" onClick={back}>
        <ArrowLeft />
        {t.back}
      </button>
      <header className="pagehead builder-head">
        <div>
          <p className="eyebrow">
            {"entries" in r.body ? p.preparation : p.delivery} · {t.order} №{" "}
            {r.number} · {date(r.created)}
          </p>
          <h1>
            {"entries" in r.body
              ? p.preparation + " · " + r.body.year
              : objectTitle(r.body.customer)}
          </h1>
          {customerMeta && <p className="object-meta">{customerMeta}</p>}
        </div>
        <span className="draft">{statuses[r.status]}</span>
      </header>
      {msg && <p role="status">{msg}</p>}
      {err && <p role="alert">{err}</p>}
      <div className="layout">
        <section className="panel">
          <h2>
            {"emails" in r.body && <Mail />}
            {t.content}
          </h2>
          <fieldset disabled={busy}>
            {"entries" in r.body ? (
              <PreparationContents
                body={r.body}
                completed={r.completed}
                toggle={toggle}
              />
            ) : (
              <Contents body={r.body} completed={r.completed} toggle={toggle} />
            )}
          </fieldset>
          {r.body.instructions && <p>{r.body.instructions}</p>}
          {!!r.revisions?.length && (
            <details className="advanced">
              <summary>
                {t.changed} · {t.history}
              </summary>
              {r.revisions.map((x) => (
                <div key={x.version}>
                  <b>{date(x.changed)}</b>
                  <pre>{describe(x.body)}</pre>
                </div>
              ))}
            </details>
          )}
        </section>
        <aside className="panel stack">
          {role === "executor" && (
            <>
              <label>
                {t.status}
                <select
                  aria-label={t.status}
                  disabled={busy}
                  value={r.status}
                  onChange={(e) =>
                    work({ status: e.target.value as RecordView["status"] })
                  }
                >
                  {Object.entries(statuses).map(([v, n]) => (
                    <option
                      disabled={blocked && ["READY", "SENT"].includes(v)}
                      key={v}
                      value={v}
                    >
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t.internal}
                <textarea
                  disabled={busy}
                  maxLength={6000}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    setDirty(true);
                  }}
                />
              </label>
              <button disabled={busy || !dirty} onClick={() => work({})}>
                {t.save}
              </button>
            </>
          )}
          {role === "requester" && (
            <button disabled={busy} onClick={() => edit(r.body, r.version)}>
              <Pencil />
              {t.edit}
            </button>
          )}
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(describe(r.body));
                setMessage(t.copied);
              } catch {
                setError(t.error);
              }
            }}
          >
            <Copy />
            {t.copy}
          </button>
          <button
            className="delete-order"
            disabled={busy}
            onClick={removeOrder}
          >
            <Trash2 />
            {t.deleteOrder}
          </button>
        </aside>
      </div>
    </>
  );
}
