import { getLeaveDetailsForRange } from "../leave/leave.repository";
import type { EmployeeLeavePeriod } from "../leave/leave.types";
import { getPublicHolidaysForRange } from "../public-holiday/public-holiday.repository";
import {
  getReportEmployees,
  getReportPunches,
  getReportWaivers,
} from "./report-export.repository";
import { calculateReportRows } from "./report-export.calculator";
import type { AttendanceLeave } from "./attendance.repository";
import {
  REPORT_COLUMN_KEYS,
  REPORT_MAX_RANGE_DAYS,
  type ReportColumnKey,
  type ReportExportResult,
  type ReportFormat,
} from "@/types/attendance/report-export.types";

/**
 * Orchestration for the flexible attendance report export.
 *
 * Loads the same inputs the daily/monthly calculators read (active employees,
 * raw device punches, stored waiver flags, ACTIVE leaves, active public
 * holidays) over an arbitrary inclusive date range, then reuses
 * `calculateDailyAttendance` per day through `calculateReportRows`. Nothing
 * here recomputes attendance and nothing is written.
 */

export interface ReportExportParams {
  /** Inclusive range bounds, `YYYY-MM-DD`. */
  from: string;
  to: string;
  /** Restrict to these employees; empty/undefined means all active employees. */
  employeeIds?: number[];
  columns: ReportColumnKey[];
  format: ReportFormat;
  /** Include Friday/Saturday rows. Defaults to true. */
  includeWeekends?: boolean;
}

export type ReportExportParamsResult =
  | { ok: true; params: ReportExportParams }
  | { ok: false; message: string };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_EMPLOYEE_IDS = 500;

function isValidDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

function parseEmployeeIds(raw: string | null): number[] | null {
  if (raw === null || raw.trim() === "") return [];

  const ids = raw.split(",").map((part) => part.trim());

  if (ids.length > MAX_EMPLOYEE_IDS) return null;

  const parsed: number[] = [];

  for (const id of ids) {
    if (!/^\d+$/.test(id)) return null;

    const value = Number(id);

    if (!Number.isInteger(value) || value <= 0) return null;

    parsed.push(value);
  }

  return [...new Set(parsed)];
}

function parseColumns(raw: string | null): ReportColumnKey[] | null {
  if (raw === null || raw.trim() === "") return null;

  const keys = raw.split(",").map((part) => part.trim());
  const allowed = new Set<string>(REPORT_COLUMN_KEYS);

  if (keys.length === 0 || keys.some((key) => !allowed.has(key))) {
    return null;
  }

  // Preserve the canonical column order regardless of request order.
  const selected = new Set(keys);

  return REPORT_COLUMN_KEYS.filter((key) => selected.has(key));
}

/**
 * Validates raw query parameters into `ReportExportParams`.
 * Returns a human-readable message on the first problem found.
 */
export function parseReportExportParams(
  searchParams: URLSearchParams,
): ReportExportParamsResult {
  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";

  if (!isValidDateString(from) || !isValidDateString(to)) {
    return {
      ok: false,
      message: "Provide valid from and to dates using YYYY-MM-DD.",
    };
  }

  if (from > to) {
    return { ok: false, message: "The start date must not be after the end date." };
  }

  const fromMs = Date.parse(`${from}T00:00:00.000Z`);
  const toMs = Date.parse(`${to}T00:00:00.000Z`);
  const rangeDays = Math.floor((toMs - fromMs) / 86_400_000) + 1;

  if (rangeDays > REPORT_MAX_RANGE_DAYS) {
    return {
      ok: false,
      message: `The date range must not exceed ${REPORT_MAX_RANGE_DAYS} days.`,
    };
  }

  const employeeIds = parseEmployeeIds(searchParams.get("employeeIds"));

  if (employeeIds === null) {
    return { ok: false, message: "Provide valid employeeIds." };
  }

  const columns = parseColumns(searchParams.get("columns"));

  if (columns === null || columns.length === 0) {
    return {
      ok: false,
      message: "Select at least one report column.",
    };
  }

  const format = searchParams.get("format");

  if (format !== "xlsx" && format !== "pdf") {
    return { ok: false, message: "Provide a valid format: xlsx or pdf." };
  }

  // Weekends are included unless explicitly disabled ("false"/"0").
  const includeWeekendsRaw = searchParams.get("includeWeekends");
  const includeWeekends =
    includeWeekendsRaw !== "false" && includeWeekendsRaw !== "0";

  return {
    ok: true,
    params: {
      from,
      to,
      employeeIds: employeeIds.length > 0 ? employeeIds : undefined,
      columns,
      format,
      includeWeekends,
    },
  };
}

/**
 * Loads report data and builds the employee/date rows.
 * Read-only: no writes of any kind.
 */
export async function buildReportExport(
  params: ReportExportParams,
): Promise<ReportExportResult> {
  const [employees, punches, waiversRaw, leaveDetails, publicHolidayDetails] =
    await Promise.all([
      getReportEmployees(),
      getReportPunches(params.from, params.to),
      getReportWaivers(params.from, params.to),
      getLeaveDetailsForRange(params.from, params.to),
      getPublicHolidaysForRange(params.from, params.to),
    ]);

  // Specific selection: keep only requested IDs. Unknown or inactive IDs
  // simply produce no rows, matching how the calculators treat them.
  const selectedEmployees = params.employeeIds
    ? employees.filter((employee) =>
        params.employeeIds!.includes(employee.employeeId),
      )
    : employees;

  const waivers = new Map<string, boolean>();
  for (const waiver of waiversRaw) {
    waivers.set(`${waiver.employeeId}|${waiver.attendanceDate}`, waiver.waiver);
  }

  const leaves: AttendanceLeave[] = leaveDetails.map(
    (leave: EmployeeLeavePeriod) => ({
      employeeId: leave.employeeId,
      dateFrom: leave.dateFrom,
      dateTo: leave.dateTo,
      leaveType: leave.leaveType,
    }),
  );

  const publicHolidays = publicHolidayDetails.map((holiday) => ({
    dateFrom: holiday.dateFrom,
    dateTo: holiday.dateTo,
  }));

  const rows = calculateReportRows({
    from: params.from,
    to: params.to,
    employees: selectedEmployees,
    punches,
    waivers,
    leaves,
    publicHolidays,
    includeWeekends: params.includeWeekends,
  });

  return {
    meta: {
      from: params.from,
      to: params.to,
      format: params.format,
      columns: params.columns,
      employeeCount: selectedEmployees.length,
      rowCount: rows.length,
      generatedAt: new Date().toISOString(),
    },
    rows,
  };
}
