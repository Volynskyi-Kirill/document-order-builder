import { prep, t } from "../config/text";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(action: string, body?: unknown): Promise<T> {
  const res = await fetch("/api/" + action, {
    cache: "no-store",
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  }).catch(() => {
    throw Error(navigator.onLine ? t.error : t.offline);
  });
  if (res.status === 401 && action !== "login" && action !== "session")
    window.dispatchEvent(new Event("bureau-session-ended"));
  if (!res.ok)
    throw new ApiError(
      res.status,
      res.status === 412
        ? prep.refresh
        : res.status === 409
          ? t.conflict
          : res.status === 401
            ? t.expired
            : res.status === 400
              ? (body as { body?: { kind?: string } })?.body?.kind ===
                "preparation"
                ? prep.invalid
                : t.invalid
              : t.error,
    );
  return res.json();
}
export type Choice = {
  id: string | null;
  source: string | null;
  name: string;
  object: string;
  original: string | null;
  year: string;
  num: string | null;
  protocols?: string | null;
};
export async function draftKey(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.from(secret.match(/../g)!, (x) => parseInt(x, 16)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal(key: CryptoKey, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(text),
    ),
  );
  return JSON.stringify([Array.from(iv), Array.from(bytes)]);
}
export async function unseal(key: CryptoKey, raw: string) {
  const [iv, bytes] = JSON.parse(raw);
  return new TextDecoder().decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(iv) },
      key,
      new Uint8Array(bytes),
    ),
  );
}
