/** Laboratory and imaging orders and their results: vocabulary and rules shared by the server, the screens and tests. */

export const DIAGNOSTIC_KINDS = ["laboratory", "imaging"] as const;
export type DiagnosticKind = (typeof DIAGNOSTIC_KINDS)[number];

export const ORDER_URGENCIES = ["routine", "urgent"] as const;
export type OrderUrgency = (typeof ORDER_URGENCIES)[number];

export const ORDER_EVENT_KINDS = ["performed", "closed"] as const;
export type OrderEventKind = (typeof ORDER_EVENT_KINDS)[number];

export const RESULT_FLAGS = ["low", "high", "abnormal"] as const;
export type ResultFlag = (typeof RESULT_FLAGS)[number];

export const RESULT_EVENT_KINDS = ["reviewed", "patient_informed"] as const;
export type ResultEventKind = (typeof RESULT_EVENT_KINDS)[number];

export type OrderStatus = "ordered" | "performed" | "result_received" | "reviewed" | "closed" | "cancelled";

/** An order with no result after this many days is listed as overdue (a sample takes days, an appointment weeks). */
export const OVERDUE_DAYS: Record<DiagnosticKind, number> = { laboratory: 14, imaging: 30 };

export const MAX_VALUES = 60;

export const TEXT_LIMITS = {
  title: 160,
  conclusion: 4000,
  note: 1000,
  clinicalInfo: 1000,
  analyte: 120,
  valueText: 120,
  unit: 40,
  refText: 80,
  performer: 160,
} as const;

/**
 * Common analyses, with the unit Algerian laboratories usually print. Reference ranges are never prefilled: they
 * belong to each laboratory and are copied from its report.
 */
export const ANALYTES = {
  hb: "g/dL",
  wbc: "G/L",
  plt: "G/L",
  hct: "%",
  glucose_fasting: "g/L",
  hba1c: "%",
  chol_total: "g/L",
  hdl: "g/L",
  ldl: "g/L",
  tg: "g/L",
  creatinine: "mg/L",
  urea: "g/L",
  tsh: "mUI/L",
  alt: "UI/L",
  ast: "UI/L",
  crp: "mg/L",
  ferritin: "ng/mL",
  vit_d: "ng/mL",
  inr: "",
  pt: "%",
} as const satisfies Record<string, string>;
export type AnalyteCode = keyof typeof ANALYTES;
export const isAnalyteCode = (value: unknown): value is AnalyteCode => typeof value === "string" && Object.hasOwn(ANALYTES, value);

/** Panels offered when ordering and when typing a report: one click adds their lines or rows. */
export const LAB_PANELS = {
  cbc: ["hb", "wbc", "plt", "hct"],
  glucose: ["glucose_fasting"],
  hba1c: ["hba1c"],
  lipids: ["chol_total", "hdl", "ldl", "tg"],
  renal: ["creatinine", "urea"],
  thyroid: ["tsh"],
  liver: ["alt", "ast"],
  crp: ["crp"],
  ferritin: ["ferritin"],
  vit_d: ["vit_d"],
  coagulation: ["pt", "inr"],
} as const satisfies Record<string, readonly AnalyteCode[]>;
export type LabPanel = keyof typeof LAB_PANELS;

export const IMAGING_EXAMS = [
  "chest_xray",
  "dental_panoramic",
  "cone_beam",
  "abdominal_ultrasound",
  "pelvic_ultrasound",
  "thyroid_ultrasound",
  "echocardiography",
  "ct",
  "mri",
  "mammography",
] as const;
export type ImagingExam = (typeof IMAGING_EXAMS)[number];

export class DiagnosticsError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export const cleanText = (value: string | null | undefined, max: number) => {
  const text = (value ?? "").trim();
  if (!text) return null;
  if (text.length > max) throw new DiagnosticsError("tooLong");
  return text;
};

/** "4,5" and "4.5" are the same number; anything else that is not a plain number is refused. */
export function parseNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : Number.NaN;
  const text = String(value).trim().replace(/\s+/g, "").replace(",", ".");
  if (!text) return null;
  return /^[-+]?\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
}

/**
 * Display (and input prefill) of a measured value in the interface language: "1,32" in French, "1.32" in English.
 * Latin digits in every language, as on Algerian laboratory reports; no grouping, so "1250" stays one token.
 */
export function formatResultNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 3, useGrouping: false, numberingSystem: "latn" }).format(value);
}

/** Reference range as printed on reports: "12 – 16", "≤ 6,5", "≥ 60", or the laboratory's own text. */
export function formatRange(
  v: { refLow: number | null; refHigh: number | null; refText: string | null },
  locale: string,
): string {
  const f = (n: number) => formatResultNumber(n, locale);
  if (v.refLow !== null && v.refHigh !== null) return `${f(v.refLow)} – ${f(v.refHigh)}`;
  if (v.refLow !== null) return `≥ ${f(v.refLow)}`;
  if (v.refHigh !== null) return `≤ ${f(v.refHigh)}`;
  return v.refText ?? "";
}

/** Informative mark only: outside the laboratory's own range. It never replaces the doctor's reading. */
export function computeFlag(value: number | null, low: number | null, high: number | null): ResultFlag | null {
  if (value === null) return null;
  if (low !== null && value < low) return "low";
  if (high !== null && value > high) return "high";
  return null;
}

/** Name used to put the same analysis of several reports on one curve. */
export function analyteKey(code: string | null, label: string): string {
  if (code) return `code:${code}`;
  return `label:${label.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()}`;
}

export type OrderFacts = {
  cancelled: boolean;
  closed: boolean;
  performed: boolean;
  results: number;
  unreviewed: number;
};

export function orderStatus(facts: OrderFacts): OrderStatus {
  if (facts.cancelled) return "cancelled";
  if (facts.results > 0) return facts.unreviewed > 0 ? "result_received" : "reviewed";
  if (facts.closed) return "closed";
  return facts.performed ? "performed" : "ordered";
}

/** Waiting for a result for longer than usual. */
export function isOverdue(kind: DiagnosticKind, status: OrderStatus, issuedOn: string, today: string): boolean {
  if (status !== "ordered" && status !== "performed") return false;
  const due = new Date(`${issuedOn}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + OVERDUE_DAYS[kind]);
  return due.toISOString().slice(0, 10) < today;
}

type Printed = { fr: string; en: string; ar: string };

/** Line printed on the order when a panel is picked, in the order's language (laboratories read French names). */
export const LAB_PANEL_LINES: Record<LabPanel, Printed> = {
  cbc: { fr: "FNS (formule numération sanguine)", en: "Full blood count", ar: "تعداد الدم الكامل (FNS)" },
  glucose: { fr: "Glycémie à jeun", en: "Fasting blood glucose", ar: "نسبة السكر في الدم على الريق" },
  hba1c: { fr: "Hémoglobine glyquée (HbA1c)", en: "Glycated haemoglobin (HbA1c)", ar: "الهيموغلوبين السكري (HbA1c)" },
  lipids: { fr: "Bilan lipidique (cholestérol total, HDL, LDL, triglycérides)", en: "Lipid profile (total cholesterol, HDL, LDL, triglycerides)", ar: "تحليل الدهون (الكوليسترول الكلي، HDL، LDL، الدهون الثلاثية)" },
  renal: { fr: "Urée, créatinine", en: "Urea, creatinine", ar: "اليوريا، الكرياتينين" },
  thyroid: { fr: "TSH", en: "TSH", ar: "TSH" },
  liver: { fr: "Transaminases (ASAT, ALAT)", en: "Liver enzymes (AST, ALT)", ar: "إنزيمات الكبد (ASAT، ALAT)" },
  crp: { fr: "CRP", en: "CRP", ar: "CRP" },
  ferritin: { fr: "Ferritinémie", en: "Serum ferritin", ar: "الفيريتين" },
  vit_d: { fr: "Vitamine D (25-OH)", en: "Vitamin D (25-OH)", ar: "فيتامين د (25-OH)" },
  coagulation: { fr: "TP, INR", en: "Prothrombin time, INR", ar: "TP، INR" },
};

export const IMAGING_EXAM_LINES: Record<ImagingExam, Printed> = {
  chest_xray: { fr: "Radiographie thoracique de face", en: "Chest X-ray (PA)", ar: "صورة أشعة للصدر من الأمام" },
  dental_panoramic: { fr: "Radiographie panoramique dentaire", en: "Dental panoramic X-ray", ar: "صورة بانورامية للأسنان" },
  cone_beam: { fr: "Cone beam (CBCT)", en: "Cone beam CT (CBCT)", ar: "تصوير مقطعي مخروطي (CBCT)" },
  abdominal_ultrasound: { fr: "Échographie abdominale", en: "Abdominal ultrasound", ar: "تصوير البطن بالصدى" },
  pelvic_ultrasound: { fr: "Échographie pelvienne", en: "Pelvic ultrasound", ar: "تصوير الحوض بالصدى" },
  thyroid_ultrasound: { fr: "Échographie thyroïdienne", en: "Thyroid ultrasound", ar: "تصوير الغدة الدرقية بالصدى" },
  echocardiography: { fr: "Échographie cardiaque", en: "Echocardiography", ar: "تصوير القلب بالصدى" },
  ct: { fr: "Scanner (TDM)", en: "CT scan", ar: "تصوير مقطعي (سكانير)" },
  mri: { fr: "IRM", en: "MRI", ar: "تصوير بالرنين المغناطيسي" },
  mammography: { fr: "Mammographie", en: "Mammography", ar: "تصوير الثدي بالأشعة" },
};
