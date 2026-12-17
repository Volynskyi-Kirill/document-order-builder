import type { Listing } from "./preparation";

const natural = new Intl.Collator("ru", { numeric: true });

export function compareNumbers(a?: string | null, b?: string | null) {
  return Number(!a) - Number(!b) || natural.compare(a ?? "", b ?? "");
}

export function compareSources(a: Listing, b: Listing) {
  return (
    compareNumbers(a.number, b.number) ||
    natural.compare(a.name, b.name) ||
    b.year - a.year ||
    natural.compare(a.path, b.path) ||
    a.id.localeCompare(b.id)
  );
}

export function sourceName({ number, name }: Pick<Listing, "name" | "number">) {
  if (!number || !name.startsWith(number)) return name;
  return name.slice(number.length).replace(/^[\s._–—-]+/, "") || name;
}
