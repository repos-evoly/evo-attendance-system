import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  generateReportPdf,
  loadPdfFont,
  shapeTextForPdf,
} from "./report-export.pdf";
import type {
  ReportColumnKey,
  ReportExportResult,
} from "@/types/attendance/report-export.types";

describe("shapeTextForPdf", () => {
  it("returns plain text unchanged", () => {
    expect(shapeTextForPdf("Ahmed Mohamed")).toBe("Ahmed Mohamed");
    expect(shapeTextForPdf("09:00")).toBe("09:00");
  });

  it("reshapes Arabic into presentation forms", () => {
    const shaped = shapeTextForPdf("أحمد");

    // Presentation forms live in the U+FE70..U+FEFF / U+FB50..U+FDFF blocks.
    expect(shaped).not.toBe("أحمد");
    expect(
      [...shaped].some((char) => {
        const code = char.codePointAt(0)!;
        return (code >= 0xfb50 && code <= 0xfdff) || (code >= 0xfe70 && code <= 0xfeff);
      }),
    ).toBe(true);
  });

  it("handles mixed Arabic/Latin names", () => {
    const shaped = shapeTextForPdf("Mohamed أحمد");

    expect(shaped.length).toBeGreaterThan(0);
    expect(shaped).toContain("Mohamed");
  });

  it("reverses multi-word Arabic names into visual order", () => {
    // "محمد العريبي" must come out as the visual (left-to-right) sequence:
    // the second word first, each word's letters reversed, all in
    // presentation forms.
    const shaped = shapeTextForPdf("محمد العريبي");

    expect(shaped).toBe("ﻲﺒﻳﺮﻌﻟﺍ ﺪﻤﺤﻣ");
  });

  it("keeps diacritics and repeated letters shaped", () => {
    const shaped = shapeTextForPdf("سارة أحمد");

    expect(shaped).not.toBe("سارة أحمد");
    expect(
      [...shaped].every((char) => {
        const code = char.codePointAt(0)!;
        // Presentation forms, spaces, or Latin digits/punctuation only.
        return (
          (code >= 0xfb50 && code <= 0xfdff) ||
          (code >= 0xfe70 && code <= 0xfeff) ||
          code === 0x20 ||
          (code >= 0x30 && code <= 0x39)
        );
      }),
    ).toBe(true);
  });
});

describe("loadPdfFont", () => {
  const fontPath = path.join(
    process.cwd(),
    "src",
    "assets",
    "fonts",
    "Amiri-Regular.ttf",
  );

  it("maps shaped presentation forms to their glyphs without re-shaping", () => {
    const font = loadPdfFont(fontPath);
    const shaped = shapeTextForPdf("محمد العريبي");

    const run = font.layout(shaped);
    const cmapIds = [...shaped].map(
      (char) => font.glyphForCodePoint(char.codePointAt(0)!).id,
    );

    // Every glyph must be the direct cmap mapping of its presentation-form
    // code point. If fontkit's Arabic shaper ran, GSUB would substitute
    // different glyph ids and letters would disconnect.
    expect(run.glyphs.map((glyph) => glyph.id)).toEqual(cmapIds);
  });
});

describe("generateReportPdf", () => {
  const result: ReportExportResult = {
    meta: {
      from: "2020-01-06",
      to: "2020-01-07",
      format: "pdf",
      columns: ["employeeId", "fullName", "date", "status"],
      employeeCount: 1,
      rowCount: 2,
      generatedAt: "2020-01-08T00:00:00.000Z",
    },
    rows: [
      {
        employeeId: 7,
        fullName: "أحمد محمد علي",
        date: "2020-01-06",
        status: "PRESENT",
        checkIn: "09:00",
        checkOut: "15:00",
        firstPunchIn: "09:00",
        scheduledIn: "09:00:00",
        lateMinutes: 0,
        requiredMinutes: 360,
        actualMinutes: 360,
        missingMinutes: 0,
      },
      {
        employeeId: 7,
        fullName: "أحمد محمد علي",
        date: "2020-01-07",
        status: "ABSENT",
        checkIn: null,
        checkOut: null,
        firstPunchIn: null,
        scheduledIn: "09:00:00",
        lateMinutes: 0,
        requiredMinutes: 360,
        actualMinutes: 0,
        missingMinutes: 360,
      },
    ],
  };

  it("produces a valid PDF buffer with an Arabic employee name", async () => {
    const file = await generateReportPdf(result, [
      "employeeId",
      "fullName",
      "date",
      "status",
    ]);

    expect(file.filename).toBe(
      "employee-attendance-report-2020-01-06-to-2020-01-07.pdf",
    );
    expect(file.contentType).toBe("application/pdf");
    expect(file.body.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(file.body.length).toBeGreaterThan(1000);
  });

  it("switches to landscape when many columns are selected", async () => {
    const file = await generateReportPdf(result, [
      "employeeId",
      "fullName",
      "date",
      "status",
      "checkIn",
      "checkOut",
      "firstPunchIn",
      "scheduledIn",
      "lateMinutes",
      "requiredMinutes",
      "actualMinutes",
      "missingMinutes",
    ]);

    expect(file.body.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("does not emit blank pages from footer or mid-row auto-pagination", async () => {
    const columns: ReportColumnKey[] = [
      "employeeId",
      "fullName",
      "date",
      "status",
      "checkIn",
      "checkOut",
      "firstPunchIn",
      "scheduledIn",
      "lateMinutes",
      "requiredMinutes",
      "actualMinutes",
      "missingMinutes",
    ];

    // 120 rows in landscape fit on ~7 pages; pdfkit's line wrapper used to
    // add a blank page per footer draw and mid-row, roughly doubling the
    // count.
    const rows = Array.from({ length: 120 }, (_, index) => ({
      ...result.rows[0]!,
      employeeId: 100 + (index % 10),
      date: `2020-01-${String((index % 28) + 1).padStart(2, "0")}`,
    }));

    const file = await generateReportPdf(
      { ...result, rows, meta: { ...result.meta, rowCount: rows.length } },
      columns,
    );

    const pageCount = (
      file.body.toString("latin1").match(/\/Type \/Page[^s]/g) || []
    ).length;

    expect(pageCount).toBeGreaterThan(1);
    expect(pageCount).toBeLessThanOrEqual(8);
  });
});
