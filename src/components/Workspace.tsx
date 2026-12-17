"use client";
import { useEffect, useState } from "react";
import {
  Layers3,
  LogOut,
  ArrowRight,
  KeyRound,
  UserRound,
  BriefcaseBusiness,
  FolderOpen,
} from "lucide-react";
import { api, draftKey } from "../lib/client";
import { type OrderBody, type Role, type RecordView } from "../lib/order";
import { PreparationBuilder } from "./PreparationBuilder";
import { prep, t } from "../config/text";
import { Builder } from "./Builder";
import { History, Detail } from "./Orders";
export function Workspace() {
  const [role, setRole] = useState<Role | null>(null),
    [key, setKey] = useState<CryptoKey | null>(null),
    [profile, setProfile] = useState<Role>("requester"),
    [password, setPassword] = useState(""),
    [err, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [online, setOnline] = useState(true),
    [page, setPage] = useState(""),
    [edit, setEdit] = useState<{ body: OrderBody; version: number } | null>(
      null,
    ),
    [message, setMessage] = useState(""),
    [loading, setLoading] = useState(true);
  async function session() {
    const s = await api<{ role: Role; key: string }>("session");
    setKey(await draftKey(s.key));
    setRole(s.role);
  }
  useEffect(() => {
    session()
      .catch((e) => {
        if (e.message !== t.expired) setError(t.error);
      })
      .finally(() => setLoading(false));
    const sync = () => setOnline(navigator.onLine),
      nav = () => setPage(location.hash.slice(1));
    const lock = () => {
      setRole(null);
      setKey(null);
      setEdit(null);
      setMessage("");
      setError(t.expired);
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener("bureau-session-ended", lock);
    window.addEventListener("pageshow", restore);
    sync();
    nav();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    window.addEventListener("hashchange", nav);
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      window.removeEventListener("bureau-session-ended", lock);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
      window.removeEventListener("hashchange", nav);
    };
  }, []);
  useEffect(() => {
    if (!role || !page.startsWith("edit/") || edit?.body.id === page.slice(5))
      return;
    let live = true;
    api<RecordView<OrderBody>>("order?id=" + encodeURIComponent(page.slice(5)))
      .then((row) => {
        if (live) setEdit({ body: row.body, version: row.version });
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [role, page, edit]);
  function go(p: string) {
    location.hash = p;
    setPage(p);
    window.scrollTo(0, 0);
  }
  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("login", { role: profile, password });
      await session();
      setPassword("");
      setError("");
    } catch {
      setError(t.authFail);
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    try {
      await api("logout", {});
      setRole(null);
      setKey(null);
      setEdit(null);
      setMessage("");
      setError("");
      go("");
    } catch {
      setError(t.error);
    }
  }
  const history = page === "orders" || (role === "executor" && !page);
  const editing = page.startsWith("edit/") ? edit : null;
  const initial = editing?.body;
  const preparing = page === "prepare" || !!(initial && "entries" in initial);
  const finish = (id: string) => {
    setMessage(editing ? t.saved : t.created);
    setEdit(null);
    go("order/" + id);
  };
  return (
    <>
      <header className="bar">
        <div className="barinner">
          <div className="brand">
            <span className="mark">
              <Layers3 />
            </span>
            {t.brand}
          </div>
          {role && (
            <nav>
              {role === "requester" && (
                <>
                  <button
                    className={preparing ? "active" : ""}
                    onClick={() => {
                      setEdit(null);
                      go("prepare");
                    }}
                  >
                    {prep.preparation}
                  </button>
                  <button
                    className={
                      !preparing && !history && !page.startsWith("order/")
                        ? "active"
                        : ""
                    }
                    onClick={() => {
                      setEdit(null);
                      go("");
                    }}
                  >
                    {prep.delivery}
                  </button>
                </>
              )}
              <button
                className={history || page.startsWith("order/") ? "active" : ""}
                onClick={() => go("orders")}
              >
                {t.orders}
              </button>
            </nav>
          )}
          {role && (
            <button
              className="exit"
              title={t.logout}
              aria-label={t.logout}
              onClick={signOut}
            >
              <LogOut />
            </button>
          )}
        </div>
      </header>
      <main>
        {!online && <p role="alert">{t.offline}</p>}
        {loading ? (
          <p>{t.loading}</p>
        ) : !role ? (
          <section className="loginwrap">
            <div className="loginbanner">
              <FolderOpen size={52} />
              <div className="paper p1" />
              <div className="paper p2" />
              <div className="folderart">
                <Layers3 size={45} />
              </div>
            </div>
            <form className="loginform" onSubmit={signIn}>
              <p className="eyebrow">{t.private}</p>
              <h1>{t.access}</h1>
              <p>{t.loginHint}</p>
              <div className="roles">
                {(["requester", "executor"] as const).map((v) => (
                  <button
                    type="button"
                    className={profile === v ? "on" : ""}
                    aria-pressed={profile === v}
                    onClick={() => setProfile(v)}
                    key={v}
                  >
                    {v === "requester" ? <UserRound /> : <BriefcaseBusiness />}
                    {t[v]}
                  </button>
                ))}
              </div>
              <input hidden autoComplete="username" value={profile} readOnly />
              <label>
                {t.password}
                <span className="searchbox">
                  <KeyRound size={17} />
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </span>
              </label>
              {err && <p role="alert">{err}</p>}
              <button className="primary full" disabled={busy}>
                {t.login}
                <ArrowRight />
              </button>
            </form>
          </section>
        ) : (
          <>
            {err && <p role="alert">{err}</p>}
            {page.startsWith("order/") ? (
              <Detail
                key={page}
                id={page.slice(6)}
                message={message}
                role={role}
                back={() => go("orders")}
                edit={(body, version) => {
                  setEdit({ body, version });
                  go("edit/" + body.id);
                }}
              />
            ) : history || role === "executor" ? (
              <History
                open={(id) => {
                  setMessage("");
                  go("order/" + id);
                }}
              />
            ) : page.startsWith("edit/") && edit?.body.id !== page.slice(5) ? (
              <p>{t.loading}</p>
            ) : (
              key &&
              (preparing ? (
                <PreparationBuilder
                  key={page}
                  draftKey={key}
                  initial={
                    initial && "entries" in initial ? initial : undefined
                  }
                  version={editing?.version}
                  finish={finish}
                />
              ) : (
                <Builder
                  key={page}
                  draftKey={key}
                  initial={initial && "emails" in initial ? initial : undefined}
                  version={editing?.version}
                  finish={finish}
                />
              ))
            )}
          </>
        )}
      </main>
    </>
  );
}
