export const MIN_DOCUMENT_YEAR = 2024;

export const groups = {
  protocol: "Протоколы",
  account: "Бухгалтерия",
  contract: "Договор",
  custom: "Дополнительно",
};
export const formats = { word: "Word", pdf: "PDF", excel: "Excel" };
export const stamps = { signed: "С печатью", plain: "Без печати" };
const accounting = (
  format: "excel" | "pdf",
  stamp: keyof typeof stamps,
  order: number,
  available = true,
) =>
  ({
    name: "Рахунок + акт",
    group: "account",
    format,
    stamp,
    order,
    available,
    icon: "sheet",
    description: "Рахунок и акт в одном комплекте.",
  }) as const;
export const catalog = {
  PROTOCOLS_WORD: {
    name: "Протоколы Word",
    description: "Полный комплект исходных документов Word.",
    group: "protocol",
    format: "word",
    stamp: null,
    icon: "file",
    order: 1,
    available: true,
  },
  PROTOCOLS_PDF: {
    name: "Общий PDF",
    description:
      "Технический отчёт, протоколы и Свідоцтво ЕТЛ с Додатком в конце.",
    group: "protocol",
    format: "pdf",
    stamp: null,
    icon: "files",
    order: 2,
    available: true,
  },
  ACCOUNTING_EXCEL_UNSIGNED: accounting("excel", "plain", 3),
  ACCOUNTING_EXCEL_STAMPED: accounting("excel", "signed", 4, false),
  ACCOUNTING_PDF_STAMPED: accounting("pdf", "signed", 5),
  ACCOUNTING_PDF_UNSIGNED: accounting("pdf", "plain", 6, false),
  CONTRACT_WORD: {
    name: "Договор",
    description: "Договор в формате Word.",
    group: "contract",
    format: "word",
    stamp: null,
    icon: "contract",
    order: 7,
    available: true,
  },
} as const;
export type DocId = keyof typeof catalog;
export const docIds = Object.keys(catalog) as [DocId, ...DocId[]];
export const availableDocIds = docIds.filter((id) => catalog[id].available);
const configuredPresets = [
  {
    name: "Полный комплект",
    icon: "package",
    ids: [
      "PROTOCOLS_WORD",
      "PROTOCOLS_PDF",
      "ACCOUNTING_EXCEL_UNSIGNED",
      "CONTRACT_WORD",
    ],
  },
  {
    name: groups.protocol,
    icon: "files",
    ids: ["PROTOCOLS_WORD", "PROTOCOLS_PDF"],
  },
  {
    name: "Для оригиналов",
    icon: "folder",
    ids: ["ACCOUNTING_EXCEL_UNSIGNED", "CONTRACT_WORD"],
  },
  { name: "Бухгалтерия PDF", icon: "sheet", ids: ["ACCOUNTING_PDF_STAMPED"] },
] satisfies { name: string; icon: string; ids: DocId[] }[];
export const presets = configuredPresets
  .map((preset) => ({
    ...preset,
    ids: preset.ids.filter((id: DocId) => catalog[id].available),
  }))
  .filter((preset) => preset.ids.length > 0);
export const recipients = {
  father: "fop.vdv",
  katya: "Кате",
  customer: "Заказчику",
  other: "Другой получатель",
};
export const statuses = {
  NEW: "Новый",
  CLARIFY: "Требует уточнения",
  WORKING: "В работе",
  READY: "Готов",
  SENT: "Отправлен",
};
export function docLabel(id: DocId) {
  const d = catalog[id],
    f = formats[d.format];
  return [
    d.name,
    ...(d.name.includes(f) ? [] : [f]),
    ...(d.stamp ? [stamps[d.stamp]] : []),
  ].join(" · ");
}
