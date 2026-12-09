import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { Resvg } from "@resvg/resvg-js";
import type { AuthIdentity } from "../lib/auth";
import { lookupCentralEmployee } from "../lib/central-access";
import type { DashboardPeriod } from "../lib/dashboard";
import { toCategorySlug } from "../lib/idp-contract";
import { prisma } from "../lib/prisma";
import {
  getAdminAnalytics,
  getMentorAnalytics,
} from "./admin-analytics-service";
import { styleWorksheet } from "./data-transfer-service";

export type AnalyticsExportFormat = "xlsx" | "pdf";
export type AnalyticsExportSource = "staff" | "mentor";
type Analytics = Awaited<ReturnType<typeof getAdminAnalytics>>;

export const MAX_EXPORT_ROWS = 50_000;
export const TOP_STAFF_ALL_UNITS = 10;

const BRAND = "#7E1518";
const BRAND_LIGHT = "#fbf3f3";
const BRAND_BORDER = "#ecc8c9";
const MUTED = "#6b7280";
const CATEGORY_LABELS: Record<string, string> = {
  career: "Career",
  "physical-health": "Physical Health",
  spirituality: "Spirituality",
  "mental-health": "Mental Health",
  community: "Community Involvement",
};
const CATEGORY_COLORS: Record<string, string> = {
  career: "#7E1518",
  "physical-health": "#a8383b",
  spirituality: "#cc6f71",
  "mental-health": "#b45309",
  community: "#57534e",
};

let logoPng: Buffer | null | undefined;

async function loadLogoPng() {
  if (logoPng !== undefined) return logoPng;
  try {
    const path = new URL(
      "../../../client/public/Millennia-World-School-Logo-Only.svg",
      import.meta.url,
    );
    const svg = await Bun.file(path).text();
    logoPng = Buffer.from(
      new Resvg(svg, { fitTo: { mode: "width", value: 96 } }).render().asPng(),
    );
  } catch {
    logoPng = null;
  }
  return logoPng;
}

export class AnalyticsExportTooLargeError extends Error {
  constructor() {
    super(
      `This export has more than ${MAX_EXPORT_ROWS.toLocaleString("en-US")} activities. Choose a shorter period or a single unit.`,
    );
    this.name = "AnalyticsExportTooLargeError";
  }
}

function hours(minutes: number) {
  return Number((minutes / 60).toFixed(2));
}

function formatHours(minutes: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(
    minutes / 60,
  );
}

function formatJakarta(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

// Staff ranked by hours, most first. Ties go by name.
export function rankStaff(staff: Analytics["staff"]) {
  return [...staff].sort(
    (left, right) =>
      right.durationMinutes - left.durationMinutes ||
      right.entries - left.entries ||
      left.name.localeCompare(right.name),
  );
}

// Units ranked by hours, most first.
export function rankUnits(staff: Analytics["staff"]) {
  const byUnit = new Map<
    string,
    {
      unit: string;
      staff: number;
      active: number;
      entries: number;
      durationMinutes: number;
    }
  >();
  for (const person of staff) {
    const current = byUnit.get(person.unitId) ?? {
      unit: person.unit,
      staff: 0,
      active: 0,
      entries: 0,
      durationMinutes: 0,
    };
    current.staff += 1;
    if (person.entries > 0) current.active += 1;
    current.entries += person.entries;
    current.durationMinutes += person.durationMinutes;
    byUnit.set(person.unitId, current);
  }
  return [...byUnit.values()].sort(
    (left, right) =>
      right.durationMinutes - left.durationMinutes ||
      left.unit.localeCompare(right.unit),
  );
}

async function loadAnalytics(
  identity: AuthIdentity,
  source: AnalyticsExportSource,
  input: { period: DashboardPeriod; value?: string; unitId?: string },
) {
  return source === "mentor"
    ? getMentorAnalytics(identity, { period: input.period, value: input.value })
    : getAdminAnalytics(identity, input);
}

async function buildXlsx(identity: AuthIdentity, analytics: Analytics) {
  const staffByPerson = new Map(
    analytics.staff.map((person) => [person.personId, person]),
  );
  const where = {
    centralOrganizationId: identity.organizationId,
    centralPersonId: { in: [...staffByPerson.keys()] },
    createdAt: {
      gte: new Date(analytics.period.start),
      lt: new Date(analytics.period.end),
    },
  };
  const count = staffByPerson.size ? await prisma.idpEntry.count({ where }) : 0;
  if (count > MAX_EXPORT_ROWS) throw new AnalyticsExportTooLargeError();
  const entries = count
    ? await prisma.idpEntry.findMany({
        where,
        select: {
          centralPersonId: true,
          category: true,
          activity: true,
          durationMinutes: true,
          createdAt: true,
          _count: { select: { documents: true } },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      })
    : [];

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "MWS IDP";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Data");
  sheet.columns = [
    { header: "Date", key: "date", width: 20 },
    { header: "Name", key: "name", width: 28 },
    { header: "Email", key: "email", width: 32 },
    { header: "Unit", key: "unit", width: 24 },
    { header: "Category", key: "category", width: 24 },
    { header: "Activity", key: "activity", width: 60 },
    { header: "Duration (hours)", key: "hours", width: 16 },
    { header: "Documents", key: "documents", width: 12 },
  ];
  for (const entry of entries) {
    const person = staffByPerson.get(entry.centralPersonId);
    sheet.addRow({
      date: entry.createdAt,
      name: person?.name ?? "",
      email: person?.email ?? "",
      unit: person?.unit ?? "",
      category: CATEGORY_LABELS[toCategorySlug(entry.category)],
      activity: entry.activity,
      hours: hours(entry.durationMinutes),
      documents: entry._count.documents,
    });
  }
  sheet.getColumn("date").numFmt = "dd mmm yyyy hh:mm";
  styleWorksheet(sheet);
  return {
    data: new Uint8Array(await workbook.xlsx.writeBuffer()),
    rows: entries.length,
  };
}

export async function buildPdf(
  analytics: Pick<
    Analytics,
    "period" | "summary" | "categories" | "trend" | "staff"
  >,
  meta: {
    title: string;
    scopeLabel: string;
    generatedBy: string;
    showUnits: boolean;
    topStaff: number | null;
  },
): Promise<Uint8Array> {
  const doc = new PDFDocument({
    size: "A4",
    margin: 40,
    bufferPages: true,
    info: { Title: meta.title, Author: "MWS IDP" },
  });
  const chunks: Buffer[] = [];
  doc.on("data", (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolve) => doc.on("end", () => resolve()));
  const left = 40;
  const width = doc.page.width - 80;
  const bottom = doc.page.height - 50;
  const logo = await loadLogoPng();

  doc.rect(0, 0, doc.page.width, 78).fill(BRAND);
  doc
    .fill("#fff")
    .font("Helvetica-Bold")
    .fontSize(18)
    .text(meta.title, left, 24);
  doc
    .font("Helvetica")
    .fontSize(10)
    .text("MyIDP  ·  Individual Development Plan", left, 48);
  if (logo) {
    doc.image(logo, doc.page.width - 82, 10, { fit: [42, 58] });
  }

  let y = 96;
  const metaItems: Array<[string, string]> = [
    ["Scope", meta.scopeLabel],
    ["Period", analytics.period.label],
    ["Generated", formatJakarta(new Date())],
    ["Generated by", meta.generatedBy],
  ];
  doc.fontSize(9);
  metaItems.forEach(([label, value], index) => {
    const x = left + (index % 2) * (width / 2);
    const rowY = y + Math.floor(index / 2) * 14;
    doc
      .fill(MUTED)
      .text(`${label}: `, x, rowY, { continued: true, width: width / 2 - 8 })
      .fill("#111")
      .text(value);
  });
  y += 40;

  const summary = analytics.summary;
  const kpis: Array<[string, string]> = [
    ["Total hours", formatHours(summary.totalDurationMinutes)],
    ["Activities", summary.totalEntries.toLocaleString("en-US")],
    ["Active staff", `${summary.participatingStaff} / ${summary.totalStaff}`],
    ["Target achieved", `${summary.targetAchievementRate}%`],
  ];
  const cardWidth = (width - 30) / 4;
  kpis.forEach(([label, value], index) => {
    const x = left + index * (cardWidth + 10);
    doc
      .roundedRect(x, y, cardWidth, 54, 6)
      .fillAndStroke(BRAND_LIGHT, BRAND_BORDER);
    doc
      .fill(MUTED)
      .font("Helvetica")
      .fontSize(8.5)
      .text(label, x + 10, y + 10);
    doc
      .fill("#111")
      .font("Helvetica-Bold")
      .fontSize(17)
      .text(value, x + 10, y + 24, { width: cardWidth - 20 });
  });
  doc.font("Helvetica");
  y += 74;

  function heading(text: string) {
    if (y > bottom - 80) {
      doc.addPage();
      y = 40;
    }
    doc.fill("#111").font("Helvetica-Bold").fontSize(12).text(text, left, y);
    doc.font("Helvetica");
    y += 20;
  }

  heading("Hours by category");
  const maxCategory = Math.max(
    1,
    ...analytics.categories.map((item) => item.durationMinutes),
  );
  for (const item of analytics.categories) {
    doc
      .fill("#333")
      .fontSize(9)
      .text(CATEGORY_LABELS[item.category] ?? item.category, left, y + 2, {
        width: 120,
      });
    const barWidth = Math.max(
      2,
      ((width - 190) * item.durationMinutes) / maxCategory,
    );
    doc
      .roundedRect(left + 125, y, barWidth, 13, 3)
      .fill(CATEGORY_COLORS[item.category] ?? BRAND);
    doc
      .fill("#111")
      .text(
        `${formatHours(item.durationMinutes)} h`,
        left + 130 + barWidth,
        y + 2,
      );
    y += 20;
  }
  y += 12;

  if (analytics.trend.length > 0) {
    heading("Trend (hours)");
    y += 12;
    const chartHeight = 110;
    const maxTrend = Math.max(
      1,
      ...analytics.trend.map((bucket) => bucket.durationMinutes / 60),
    );
    const slot = width / analytics.trend.length;
    const showLabels = analytics.trend.length <= 16;
    doc.strokeColor("#e5e7eb").lineWidth(0.5);
    for (const fraction of [0, 0.5, 1]) {
      const lineY = y + chartHeight - chartHeight * fraction;
      doc
        .moveTo(left, lineY)
        .lineTo(left + width, lineY)
        .stroke();
      doc
        .fill(MUTED)
        .fontSize(7)
        .text(String(Math.round(maxTrend * fraction)), left - 22, lineY - 3, {
          width: 18,
          align: "right",
        });
    }
    analytics.trend.forEach((bucket, index) => {
      const value = bucket.durationMinutes / 60;
      const barHeight = (chartHeight * value) / maxTrend;
      const x = left + index * slot + slot * 0.2;
      const barWidth = slot * 0.6;
      if (barHeight > 0)
        doc
          .rect(x, y + chartHeight - barHeight, barWidth, barHeight)
          .fill(BRAND);
      if (showLabels) {
        if (value > 0)
          doc
            .fill("#111")
            .fontSize(7.5)
            .text(
              formatHours(bucket.durationMinutes),
              x - 6,
              y + chartHeight - barHeight - 10,
              { width: barWidth + 12, align: "center" },
            );
        doc
          .fill(MUTED)
          .fontSize(7.5)
          .text(bucket.label, x - 6, y + chartHeight + 4, {
            width: barWidth + 12,
            align: "center",
          });
      }
    });
    y += chartHeight + 26;
  }

  function table(
    title: string,
    head: string[],
    widths: number[],
    rows: Array<Array<string | number>>,
    rightAligned: number[],
  ) {
    heading(title);
    const drawRow = (
      cells: Array<string | number>,
      isHead: boolean,
      shaded: boolean,
    ) => {
      if (isHead || shaded)
        doc.rect(left, y - 3, width, 16).fill(isHead ? BRAND : BRAND_LIGHT);
      let x = left;
      doc
        .font(isHead ? "Helvetica-Bold" : "Helvetica")
        .fontSize(8.5)
        .fill(isHead ? "#fff" : "#111");
      cells.forEach((cell, index) => {
        const cellWidth = widths[index] ?? 0;
        doc.text(String(cell), x + 4, y, {
          width: cellWidth - 8,
          align: rightAligned.includes(index) ? "right" : "left",
          lineBreak: false,
          ellipsis: true,
        });
        x += cellWidth;
      });
      y += 16;
    };
    drawRow(head, true, false);
    if (rows.length === 0) {
      doc
        .fill(MUTED)
        .font("Helvetica")
        .fontSize(8.5)
        .text("No staff in this scope.", left + 4, y);
      y += 16;
    }
    rows.forEach((row, index) => {
      if (y > bottom - 16) {
        doc.addPage();
        y = 40;
        drawRow(head, true, false);
      }
      drawRow(row, false, index % 2 === 1);
    });
    y += 14;
  }

  if (meta.showUnits) {
    table(
      "Top units",
      ["#", "Unit", "Staff", "Active", "Activities", "Hours"],
      [
        width * 0.06,
        width * 0.42,
        width * 0.12,
        width * 0.12,
        width * 0.14,
        width * 0.14,
      ],
      rankUnits(analytics.staff).map((unit, index) => [
        index + 1,
        unit.unit,
        unit.staff,
        unit.active,
        unit.entries,
        formatHours(unit.durationMinutes),
      ]),
      [0, 2, 3, 4, 5],
    );
  }

  const ranked = rankStaff(analytics.staff);
  const shown = meta.topStaff ? ranked.slice(0, meta.topStaff) : ranked;
  table(
    meta.topStaff ? `Top ${meta.topStaff} staff` : "Staff (most hours first)",
    ["#", "Name", "Unit", "Activities", "Hours", "Target"],
    [
      width * 0.06,
      width * 0.32,
      width * 0.26,
      width * 0.12,
      width * 0.12,
      width * 0.12,
    ],
    shown.map((person, index) => [
      index + 1,
      person.name,
      person.unit,
      person.entries,
      formatHours(person.durationMinutes),
      `${person.achievementRate}%`,
    ]),
    [0, 3, 4, 5],
  );

  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(index);
    doc.page.margins.bottom = 0;
    doc
      .fontSize(7.5)
      .fill(MUTED)
      .text(
        `Confidential – MyIDP staff data  ·  Page ${index + 1} of ${range.count}`,
        left,
        doc.page.height - 30,
        { width, align: "center", lineBreak: false },
      );
  }
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}

function fileSlug(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "export"
  );
}

export async function exportAnalytics(
  identity: AuthIdentity,
  source: AnalyticsExportSource,
  format: AnalyticsExportFormat,
  input: { period: DashboardPeriod; value?: string; unitId?: string },
) {
  const [analytics, viewer] = await Promise.all([
    loadAnalytics(identity, source, input),
    lookupCentralEmployee(identity.personId).catch(() => null),
  ]);
  const allUnits = source === "staff" && analytics.scope.allUnits;
  const scopeLabel =
    source === "mentor"
      ? "Mentored staff"
      : allUnits
        ? "All units"
        : analytics.scope.label;
  const title =
    source === "mentor"
      ? "Mentoring Analytics Report"
      : "Staff Analytics Report";
  const base = `${source === "mentor" ? "mentoring" : "staff"}-analytics-${fileSlug(scopeLabel)}-${fileSlug(analytics.period.label)}`;

  let data: Uint8Array;
  let rows: number;
  if (format === "xlsx") {
    ({ data, rows } = await buildXlsx(identity, analytics));
  } else {
    data = await buildPdf(analytics, {
      title,
      scopeLabel,
      generatedBy: viewer?.full_name || identity.email,
      showUnits: allUnits || source === "mentor",
      topStaff: allUnits ? TOP_STAFF_ALL_UNITS : null,
    });
    rows = analytics.staff.length;
  }

  await prisma.idpAuditLog.create({
    data: {
      centralOrganizationId: identity.organizationId,
      actorPersonId: identity.personId,
      subjectPersonId: identity.personId,
      action: "EXPORT_ANALYTICS",
      metadata: {
        actorEmail: identity.email,
        actorRole: identity.role,
        source,
        format,
        scope: scopeLabel,
        unitId: analytics.scope.unitId,
        period: analytics.period.label,
        rows,
      },
    },
  });

  return {
    data,
    filename: `${base}.${format}`,
    contentType:
      format === "pdf"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
}
