import fs from "node:fs";
import path from "node:path";
import * as fontkit from "fontkit";
import PDFDocument from "pdfkit";
// @ts-expect-error - arabic-reshaper ships no TypeScript declarations
import ArabicReshaper from "arabic-reshaper";
import bidiFactory from "bidi-js";
import type {
  ReportColumnKey,
  ReportExportResult,
} from "@/types/attendance/report-export.types";
import {
  buildReportFilename,
  describeColumns,
  reportCellText,
} from "./report-export.format";
import type { GeneratedFile } from "./report-export.xlsx";

/**
 * PDF generation for the attendance report export.
 *
 * Arabic employee names must render correctly, so every text run passes
 * through a shaping pipeline before reaching pdfkit:
 *
 *   1. `arabic-reshaper` converts Arabic characters to their presentation
 *      forms (initial/medial/final/isolated glyphs).
 *   2. `bidi-js` (Unicode Bidirectional Algorithm) computes embedding levels
 *      and the character ranges that must be reversed for correct
 *      left-to-right display of mixed Arabic/Latin text.
 *
 * The Amiri font (SIL OFL, bundled under `src/assets/fonts`) is embedded so
 * the presentation forms and Latin text both render.
 */

const FONT_DIR = path.join(process.cwd(), "src", "assets", "fonts");
const FONT_REGULAR = path.join(FONT_DIR, "Amiri-Regular.ttf");
const FONT_BOLD = path.join(FONT_DIR, "Amiri-Bold.ttf");

// Arabic, Arabic Supplement, Arabic Extended-A, Presentation Forms-A/B.
const ARABIC_PATTERN =
  /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

const bidi = bidiFactory();

/**
 * Loads an Amiri font for pdfkit with shaping disabled.
 *
 * pdfkit delegates text layout to fontkit, which runs its own OpenType
 * shaping pipeline — including an Arabic shaper that applies the contextual
 * joining algorithm (init/medi/fina/isol) via GSUB. Our pipeline already
 * performs that shaping through `arabic-reshaper` and the bidi reordering
 * above, so fontkit shaping the result a second time corrupts the glyphs
 * (disconnected, wrongly ordered forms).
 *
 * Forcing the "latn" script makes fontkit select its default shaper, which
 * maps each presentation-form code point directly to its pre-shaped glyph
 * through the font's cmap. pdfkit's font factory accepts any object that
 * exposes a fontkit-compatible `layout()` method.
 */
export function loadPdfFont(file: string): fontkit.Font {
  // Amiri ships as plain TTFs, so `create` always resolves a single Font.
  const font = fontkit.create(fs.readFileSync(file)) as fontkit.Font;
  const originalLayout = font.layout.bind(font);

  (font as { layout: unknown }).layout = (
    text: string,
    features?: string[] | Record<string, boolean | number>,
  ) => originalLayout(text, features, "latn", null, "ltr");

  return font;
}

/**
 * Shapes and reorders text for PDF rendering. Non-Arabic text is returned
 * unchanged; Arabic runs are converted to presentation forms and the whole
 * string is reordered per the Unicode Bidirectional Algorithm.
 */
export function shapeTextForPdf(text: string): string {
  if (!ARABIC_PATTERN.test(text)) return text;

  const reshaped = ArabicReshaper.convertArabic(text);
  const embedding = bidi.getEmbeddingLevels(reshaped, "ltr");
  const characters = reshaped.split("");

  // Apply every reorder segment inside each paragraph, in order.
  for (const paragraph of embedding.paragraphs) {
    const flips = bidi.getReorderSegments(
      reshaped,
      embedding,
      paragraph.start,
      paragraph.end,
    );

    for (const flip of flips) {
      const start = flip[0];
      const end = flip[1];

      if (start === undefined || end === undefined) continue;

      let left = start;
      let right = end;

      while (left < right) {
        [characters[left], characters[right]] = [
          characters[right]!,
          characters[left]!,
        ];
        left += 1;
        right -= 1;
      }
    }
  }

  return characters.join("");
}

const INK = "#1e293b";
const MUTED = "#64748b";
const HEADER_BG: [number, number, number] = [76, 29, 149];
const ZEBRA_BG: [number, number, number] = [245, 243, 250];

const PAGE_MARGIN = 40;
const HEADER_HEIGHT = 20;
const TITLE_HEIGHT = 60;
const CELL_PADDING = 4;
const BODY_FONT_SIZE = 8;
const LANDSCAPE_COLUMN_THRESHOLD = 7;

export async function generateReportPdf(
  result: ReportExportResult,
  columns: readonly ReportColumnKey[],
): Promise<GeneratedFile> {
  const descriptors = describeColumns(columns);
  const landscape = descriptors.length > LANDSCAPE_COLUMN_THRESHOLD;

  const amiri = loadPdfFont(FONT_REGULAR);
  const amiriBold = loadPdfFont(FONT_BOLD);

  const doc = new PDFDocument({
    size: "A4",
    // pdfkit defaults the document font to the built-in "Helvetica" standard
    // font, whose AFM data is require()d from pdfkit's package directory at
    // runtime. That fails once pdfkit is bundled by Next.js because the
    // standard-font files are not traced into the build output. Supplying
    // the embedded Amiri font as the document default avoids the standard
    // font loader entirely; every text run still sets Amiri/Amiri-Bold
    // explicitly.
    font: amiri as never,
    layout: landscape ? "landscape" : "portrait",
    margins: {
      top: PAGE_MARGIN,
      bottom: PAGE_MARGIN + 18, // room for the page-number footer
      left: PAGE_MARGIN,
      right: PAGE_MARGIN,
    },
    bufferPages: true,
    info: {
      Title: `Attendance Report ${result.meta.from} to ${result.meta.to}`,
      Author: "EVO Attendance System",
      Subject: "Employee attendance report export",
    },
  });

  doc.registerFont("Amiri", amiri as never);
  doc.registerFont("Amiri-Bold", amiriBold as never);

  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const pageWidth = doc.page.width - PAGE_MARGIN * 2;

  // Column widths proportional to the descriptor weights, clamped so every
  // column stays readable.
  const totalWeight = descriptors.reduce((sum, d) => sum + d.width, 0);
  const columnWidths = descriptors.map((d) =>
    Math.max(45, (pageWidth * d.width) / totalWeight),
  );

  const drawTableHeader = () => {
    const y = doc.y;

    doc.save();
    doc.rect(PAGE_MARGIN, y, pageWidth, HEADER_HEIGHT).fill(HEADER_BG);

    let x = PAGE_MARGIN;
    doc.font("Amiri-Bold").fontSize(BODY_FONT_SIZE).fillColor("#ffffff");

    descriptors.forEach((descriptor, index) => {
      const width = columnWidths[index]! - CELL_PADDING * 2;
      doc.text(descriptor.header, x + CELL_PADDING, y + 6, {
        width,
        lineBreak: false,
        ellipsis: true,
      });
      x += columnWidths[index]!;
    });

    doc.restore();
    doc.y = y + HEADER_HEIGHT + 6;
  };

  const drawHeader = () => {
    doc.font("Amiri-Bold").fontSize(14).fillColor(INK);
    doc.text("Attendance Report", PAGE_MARGIN, doc.y);

    doc.font("Amiri").fontSize(9).fillColor(MUTED);
    doc.text(
      `Date range: ${result.meta.from} to ${result.meta.to}  ·  ` +
        `Employees: ${result.meta.employeeCount}  ·  ` +
        `Rows: ${result.meta.rowCount}  ·  ` +
        `Generated: ${result.meta.generatedAt.slice(0, 10)}`,
      PAGE_MARGIN,
      doc.y + 2,
    );

    doc.y += TITLE_HEIGHT - 20;
    drawTableHeader();
  };

  const columnX = (index: number) =>
    PAGE_MARGIN +
    columnWidths.slice(0, index).reduce((sum, w) => sum + w, 0);

  const drawRow = (
    row: (typeof result.rows)[number],
    rowIndex: number,
  ) => {
    // Measure the tallest cell so wrapped text never overlaps.
    let rowHeight = HEADER_HEIGHT;

    descriptors.forEach((descriptor, index) => {
      const text = shapeTextForPdf(reportCellText(row, descriptor.key));
      const width = columnWidths[index]! - CELL_PADDING * 2;

      doc.font("Amiri").fontSize(BODY_FONT_SIZE);
      const height = doc.heightOfString(text, {
        width,
        lineGap: 1,
      });
      rowHeight = Math.max(rowHeight, height + CELL_PADDING * 2);
    });

    const pageBottom = doc.page.height - PAGE_MARGIN - 18;

    if (doc.y + rowHeight > pageBottom) {
      doc.addPage();
      drawTableHeader();
    }

    const y = doc.y;

    // Zebra striping for readability.
    if (rowIndex % 2 === 1) {
      doc.save();
      doc.rect(PAGE_MARGIN, y, pageWidth, rowHeight).fill(ZEBRA_BG);
      doc.restore();
    }

    doc.font("Amiri").fontSize(BODY_FONT_SIZE).fillColor(INK);

    descriptors.forEach((descriptor, index) => {
      const text = shapeTextForPdf(reportCellText(row, descriptor.key));
      const width = columnWidths[index]! - CELL_PADDING * 2;

      doc.text(text, columnX(index) + CELL_PADDING, y + CELL_PADDING, {
        width,
        lineGap: 1,
        // Pagination is handled per-row above. Without an explicit height,
        // pdfkit's line wrapper treats the page bottom margin as its limit
        // and auto-adds pages mid-row (or for footers drawn inside the
        // margin), producing mostly-empty pages.
        height: Number.POSITIVE_INFINITY,
      });
    });

    doc.y = y + rowHeight + 2;
  };

  drawHeader();

  result.rows.forEach((row, index) => drawRow(row, index));

  if (result.rows.length === 0) {
    doc.font("Amiri").fontSize(10).fillColor(MUTED);
    doc.text(
      "No attendance records for the selected criteria.",
      PAGE_MARGIN,
      doc.y + 8,
    );
  }

  // Page numbers on every page (the total is only known once buffered pages
  // are complete).
  const range = doc.bufferedPageRange();

  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    doc
      .font("Amiri")
      .fontSize(8)
      .fillColor(MUTED)
      .text(
        `Page ${index - range.start + 1} of ${range.count}`,
        PAGE_MARGIN,
        doc.page.height - PAGE_MARGIN + 4,
        {
          width: pageWidth,
          align: "center",
          lineBreak: false,
          // The footer sits inside the bottom margin, below the line
          // wrapper's maxY; without this pdfkit adds a blank page per
          // footer draw.
          height: Number.POSITIVE_INFINITY,
        },
      );
  }

  doc.end();
  const body = await done;

  return {
    filename: buildReportFilename(result.meta.from, result.meta.to, "pdf"),
    contentType: "application/pdf",
    body,
  };
}
