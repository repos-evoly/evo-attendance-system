/**
 * Shared contract for the flexible Attendance Report Export
 * (`GET /api/v1/attendance/report-export`).
 *
 * These types are used by both the server generators and the export
 * configuration dialog, so they must stay free of server-only imports.
 */

/** Selectable report columns, grouped for the dialog UI. */
export const REPORT_COLUMN_GROUPS = [
  {
    label: "Employee Information",
    columns: [
      { key: "employeeId", label: "Employee ID" },
      { key: "fullName", label: "Employee Full Name" },
    ],
  },
  {
    label: "Attendance Information",
    columns: [
      { key: "date", label: "Date" },
      { key: "status", label: "Status" },
      { key: "checkIn", label: "Check-in" },
      { key: "checkOut", label: "Check-out" },
      { key: "firstPunchIn", label: "First Punch-In Time" },
      { key: "scheduledIn", label: "Scheduled Shift Start" },
      { key: "lateMinutes", label: "Late Minutes" },
    ],
  },
  {
    label: "Working Hours",
    columns: [
      { key: "requiredMinutes", label: "Required" },
      { key: "actualMinutes", label: "Actual" },
      { key: "missingMinutes", label: "Discount Hours" },
    ],
  },
] as const;

export type ReportColumnKey =
  (typeof REPORT_COLUMN_GROUPS)[number]["columns"][number]["key"];

export const REPORT_COLUMN_KEYS: readonly ReportColumnKey[] =
  REPORT_COLUMN_GROUPS.flatMap((group) =>
    group.columns.map((column) => column.key),
  );

export const REPORT_FORMATS = ["xlsx", "pdf"] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

/** Maximum inclusive span of the report date range, in days. */
export const REPORT_MAX_RANGE_DAYS = 366;

/**
 * One employee on one calendar date. Field names mirror
 * `DailyAttendanceRow` so generators never recompute attendance.
 * `firstPunchIn` carries the same value as `checkIn` (the first IN punch):
 * the calculator exposes only HH:mm, and no separate punch math is needed.
 */
export interface ReportAttendanceRow {
  employeeId: number;
  fullName: string;
  /** Calendar day this row belongs to (YYYY-MM-DD). */
  date: string;
  status: string;
  checkIn: string | null;
  checkOut: string | null;
  firstPunchIn: string | null;
  scheduledIn: string | null;
  lateMinutes: number;
  requiredMinutes: number | null;
  actualMinutes: number | null;
  missingMinutes: number | null;
}

export interface ReportExportMeta {
  from: string;
  to: string;
  format: ReportFormat;
  columns: ReportColumnKey[];
  /** Number of employees the report covers. */
  employeeCount: number;
  rowCount: number;
  generatedAt: string;
}

export interface ReportExportResult {
  meta: ReportExportMeta;
  rows: ReportAttendanceRow[];
}
