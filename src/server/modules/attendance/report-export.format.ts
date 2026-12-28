import type { ReportColumnKey } from "@/types/attendance/report-export.types";
import type { ReportAttendanceRow } from "@/types/attendance/report-export.types";
import {
  formatDuration,
  getStatusLabel,
} from "@/lib/attendance/attendance.utils";
import type { AttendanceStatus } from "@/types/attendance/daily-attendance.types";

/**
 * Shared, dependency-free helpers for the Excel and PDF generators:
 * column metadata, cell formatting and the download filename. Keeping these
 * here means both generators render identical values.
 */

export interface ReportColumnDescriptor {
  key: ReportColumnKey;
  header: string;
  /** Approximate width in Excel character units / PDF points factor. */
  width: number;
}

const DESCRIPTORS: Record<ReportColumnKey, ReportColumnDescriptor> = {
  employeeId: { key: "employeeId", header: "Employee ID", width: 12 },
  fullName: { key: "fullName", header: "Employee Full Name", width: 28 },
  date: { key: "date", header: "Date", width: 12 },
  status: { key: "status", header: "Status", width: 16 },
  checkIn: { key: "checkIn", header: "Check-in", width: 10 },
  checkOut: { key: "checkOut", header: "Check-out", width: 10 },
  firstPunchIn: { key: "firstPunchIn", header: "First Punch-In", width: 14 },
  scheduledIn: { key: "scheduledIn", header: "Scheduled Start", width: 14 },
  lateMinutes: { key: "lateMinutes", header: "Late (min)", width: 10 },
  requiredMinutes: { key: "requiredMinutes", header: "Required", width: 12 },
  actualMinutes: { key: "actualMinutes", header: "Actual", width: 12 },
  missingMinutes: { key: "missingMinutes", header: "Discount", width: 12 },
};

/** Ordered column descriptors for the selected keys (canonical order). */
export function describeColumns(
  columns: readonly ReportColumnKey[],
): ReportColumnDescriptor[] {
  const selected = new Set(columns);

  return (Object.keys(DESCRIPTORS) as ReportColumnKey[])
    .filter((key) => selected.has(key))
    .map((key) => DESCRIPTORS[key]);
}

const EMPTY = "—";

function timeOrDash(value: string | null): string {
  return value ?? EMPTY;
}

function durationOrDash(minutes: number | null): string {
  return minutes === null ? EMPTY : formatDuration(minutes);
}

/**
 * Renders one cell as display text. `null` attendance values (PENDING,
 * WEEKEND, NO_SHIFT, …) render as an em dash, matching the dashboard tables.
 */
export function reportCellText(
  row: ReportAttendanceRow,
  key: ReportColumnKey,
): string {
  switch (key) {
    case "employeeId":
      return String(row.employeeId);
    case "fullName":
      return row.fullName;
    case "date":
      return row.date;
    case "status":
      return getStatusLabel(row.status as AttendanceStatus);
    case "checkIn":
      return timeOrDash(row.checkIn);
    case "checkOut":
      return timeOrDash(row.checkOut);
    case "firstPunchIn":
      return timeOrDash(row.firstPunchIn);
    case "scheduledIn":
      return timeOrDash(row.scheduledIn);
    case "lateMinutes":
      return row.lateMinutes > 0 ? `${row.lateMinutes}m` : EMPTY;
    case "requiredMinutes":
      return durationOrDash(row.requiredMinutes);
    case "actualMinutes":
      return durationOrDash(row.actualMinutes);
    case "missingMinutes":
      return durationOrDash(row.missingMinutes);
  }
}

/** `employee-attendance-report-2026-12-01-to-2026-12-28.xlsx` */
export function buildReportFilename(
  from: string,
  to: string,
  extension: "xlsx" | "pdf",
): string {
  return `employee-attendance-report-${from}-to-${to}.${extension}`;
}
