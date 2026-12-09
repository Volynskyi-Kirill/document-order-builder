import { t } from "@/config/text";
export function GET() {
  return new Response(
    '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
      t.brand +
      '</title><body style="font:18px system-ui;background:#f5f6f1;color:#193d36;padding:8vw"><h1>' +
      t.brand +
      "</h1><p>" +
      t.offline +
      '</p><a href="/">' +
      t.open +
      "</a></body></html>",
    { headers: { "Content-Type": "text/html;charset=utf-8" } },
  );
}
