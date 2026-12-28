import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { generateReportXlsx } from "./report-export.xlsx";
import type { ReportExportResult } from "@/types/attendance/report-export.types";

const result: ReportExportResult = {
  meta: {
    from: "2020-01-06",
    to: "2020-01-07",
    format: "xlsx",
    columns: [
      "employeeId",
      "fullName",
      "date",
      "status",
      "checkIn",
      "checkOut",
    ],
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
      status: "WEEKEND",
      checkIn: null,
      checkOut: null,
      firstPunchIn: null,
      scheduledIn: "09:00:00",
      lateMinutes: 0,
      requiredMinutes: 360,
      actualMinutes: null,
      missingMinutes: null,
    },
  ],
};

describe("generateReportXlsx", () => {
  it("produces a readable xlsx with the selected columns", async () => {
    const file = await generateReportXlsx(result, [
      "employeeId",
      "fullName",
      "date",
      "status",
      "checkIn",
    ]);

    expect(file.filename).toBe(
      "employee-attendance-report-2020-01-06-to-2020-01-07.xlsx",
    );
    expect(file.contentType).toContain("spreadsheetml");
    expect(file.body.length).toBeGreaterThan(0);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      file.body as unknown as Parameters<typeof workbook.xlsx.load>[0],
    );

    const sheet = workbook.getWorksheet("Attendance Report");
    expect(sheet).toBeDefined();

    const headers = sheet!.getRow(1).values as unknown[];
    expect(headers).toContain("Employee ID");
    expect(headers).toContain("Employee Full Name");
    expect(headers).toContain("Check-in");
    expect(headers).not.toContain("Check-out"); // not selected

    // Arabic name survives the round trip as Unicode text.
    const nameCell = sheet!.getRow(2).getCell(2).value;
    expect(nameCell).toBe("أحمد محمد علي");

    // Null check-out renders as the placeholder, not "null".
    const checkInCell = sheet!.getRow(3).getCell(5).value;
    expect(checkInCell).toBe("—");
  });
});
