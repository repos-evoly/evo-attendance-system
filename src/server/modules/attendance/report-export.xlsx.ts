import ExcelJS from "exceljs";
import type {
  ReportColumnKey,
  ReportExportResult,
} from "@/types/attendance/report-export.types";
import {
  buildReportFilename,
  describeColumns,
  reportCellText,
} from "./report-export.format";

/**
 * Excel (.xlsx) generation for the attendance report export.
 *
 * Uses exceljs to produce a real workbook: one "Attendance Report" sheet in
 * right-to-left presentation order, styled header, frozen header row, tuned
 * column widths and Arabic employee names preserved as Unicode text.
 */

const HEADER_FILL: ExcelJS.FillPattern = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF4C1D95" },
};

export interface GeneratedFile {
  filename: string;
  contentType: string;
  body: Buffer;
}

export async function generateReportXlsx(
  result: ReportExportResult,
  columns: readonly ReportColumnKey[],
): Promise<GeneratedFile> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "EVO Attendance System";

  const worksheet = workbook.addWorksheet("Attendance Report", {
    views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }],
  });

  const descriptors = describeColumns(columns);

  worksheet.columns = descriptors.map((descriptor) => ({
    header: descriptor.header,
    key: descriptor.key,
    width: descriptor.width,
  }));

  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = HEADER_FILL;
  headerRow.alignment = { vertical: "middle", horizontal: "center" };
  headerRow.height = 22;

  for (const row of result.rows) {
    const values: Record<string, string> = {};

    for (const descriptor of descriptors) {
      values[descriptor.key] = reportCellText(row, descriptor.key);
    }

    worksheet.addRow(values);
  }

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    row.alignment = { vertical: "middle" };
  });

  const buffer = await workbook.xlsx.writeBuffer();

  return {
    filename: buildReportFilename(result.meta.from, result.meta.to, "xlsx"),
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    body: Buffer.from(buffer),
  };
}
