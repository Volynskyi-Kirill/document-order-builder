import { Trash2, Mail, Inbox, Check } from "lucide-react";
import { type Body, type Item, years, label, recipient } from "../lib/order";
import { t } from "../config/text";
type Props = {
  body: Body;
  remove?: (email: string, item: string) => void;
  note?: (email: string, item: string, value: string) => void;
  completed?: string[];
  toggle?: (id: string) => void;
};
export function Contents({
  body,
  remove,
  note,
  completed = [],
  toggle,
}: Props) {
  function row(i: Item, e: string) {
    return (
      <div className="line" key={i.id}>
        <div className="lineTitle">
          {toggle ? (
            <input
              type="checkbox"
              checked={completed.includes(i.id)}
              aria-label={t.done + " · " + label(i)}
              onChange={() => toggle(i.id)}
            />
          ) : completed.includes(i.id) ? (
            <Check size={16} />
          ) : (
            <span className="dot" />
          )}
          <strong>{label(i)}</strong>
          {remove && (
            <button
              className="icon danger"
              onClick={() => remove(e, i.id)}
              aria-label={t.remove + " · " + label(i)}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
        {note ? (
          <details>
            <summary>
              {t.note}
              {i.note ? " •" : ""}
            </summary>
            <textarea
              value={i.note}
              maxLength={2000}
              onChange={(ev) => note(e, i.id, ev.target.value)}
            />
          </details>
        ) : (
          i.note && <small>{i.note}</small>
        )}
      </div>
    );
  }
  return (
    <>
      {body.customer.name && <h3>{body.customer.name}</h3>}
      {body.emails.map((e, n) => (
        <section className="envelope" key={e.id}>
          <div className="mailhead">
            <Mail size={17} />
            <b>
              {t.email} {n + 1}
            </b>
            <span>{recipient(e)}</span>
          </div>
          {!e.items.length ? (
            <div className="empty">
              <Inbox />
              <b>{t.empty}</b>
              <small>{t.emptyHint}</small>
            </div>
          ) : (
            years(e).map((y) => (
              <div key={y}>
                <h4>{y}</h4>
                {[null, ...body.objects.map((o) => o.id)].map((id) => {
                  const items = e.items.filter(
                    (i) => i.year === y && i.objectId === id,
                  );
                  return items.length ? (
                    <div key={id || "shared"}>
                      {body.objects.length > 0 && (
                        <small>
                          {body.objects.find((o) => o.id === id)?.name ||
                            t.shared}
                        </small>
                      )}
                      {items.map((i) => row(i, e.id))}
                    </div>
                  ) : null;
                })}
              </div>
            ))
          )}
        </section>
      ))}
    </>
  );
}
