import { prep as p, t } from "../config/text";
import {
  format,
  known,
  ready,
  line,
  sourceLabel,
  type Source,
  type Preparation,
  type Field,
} from "../lib/preparation";

export function Evidence({ source: s }: { source: Source }) {
  const warning = Object.values(s.dates).some((v) => !known(v));
  const { customer, total, numbers } = s.files[0];
  return (
    <>
      <small>
        {[
          customer,
          total,
          p.updated +
            " " +
            new Date(s.files[0].extracted).toLocaleDateString("ru-RU"),
        ]
          .filter(Boolean)
          .join(" · ")}
      </small>
      {numbers.act && numbers.invoice && numbers.act !== numbers.invoice && (
        <p role="alert">{p.numberMismatch}</p>
      )}
      {warning && <p role="alert">{p.warning}</p>}
      <details open={warning && s.files.length <= 5}>
        <summary>
          {p.files} ({s.files.length})
        </summary>
        {s.files.map((f) => (
          <div className="evidence" key={f.path}>
            <b>{f.path}</b>{" "}
            <small>
              {p.updated} {new Date(f.extracted).toLocaleString("ru-RU")}
            </small>
            {Object.entries(f.dates).map(([field, v]) => {
              const previous = f.previous?.[field as Field];
              return (
                <p key={field}>
                  {p[field as Field]} {f.numbers[field as Field]} · {format(v)}{" "}
                  {previous && (
                    <strong>
                      {p.stale} · {p.previous} {format(previous)}
                    </strong>
                  )}
                </p>
              );
            })}
            {f.evidence.map((e, i) => (
              <small key={i}>
                {e.location} · {e.raw} · {format(e.date)}
                <br />
              </small>
            ))}
          </div>
        ))}
      </details>
    </>
  );
}
export function PreparationContents({
  body,
  completed,
  toggle,
}: {
  body: Preparation;
  completed: string[];
  toggle?: (id: string) => void;
}) {
  return (
    <div className="stack">
      {body.entries.map((e) => (
        <section key={e.source.id}>
          <h3>{sourceLabel(e.source)}</h3>
          <Evidence source={e.source} />
          {e.items.map((r) => (
            <label key={r.id} className="pick">
              <input
                type="checkbox"
                checked={completed.includes(r.id)}
                disabled={!toggle || !ready(r)}
                onChange={() => toggle?.(r.id)}
                aria-label={t.done + " · " + p[r.field]}
              />
              <span>
                {line(e, r)}
                {!ready(r) && <strong> · {p.blocked}</strong>}
              </span>
            </label>
          ))}
        </section>
      ))}
    </div>
  );
}
