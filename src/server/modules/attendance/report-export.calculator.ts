import {
  calculateDailyAttendance,
  isWeekend,
  type DailyAttendanceRow,
} from "./attendance.calculator";
import { getLibyaToday } from "./monthly-attendance.calculator";
import type {
  AttendanceEmployee,
  AttendanceLeave,
  AttendancePunch,
} from "./attendance.repository";
import type { ReportAttendanceRow } from "@/types/attendance/report-export.types";

/**
 * Date-range attendance calculation for the report export.
 *
 * This is a thin orchestration layer over `calculateDailyAttendance`: every
 * day in `[from, to]` is calculated with the exact same rules as the Daily and
 * Monthly reports (first IN / last OUT punches, allowance, late minutes,
 * weekends, leave, public holidays, waivers). No attendance formula is
 * reimplemented here.
 *
 * Like the monthly report, dates after today in Libya local time
 * (Africa/Tripoli, UTC+02:00) are excluded entirely.
 *
 * Known limitation (shared with the existing reports): the calculators read
 * `employee.shift_id`, the pointer synced to the shift assignment covering
 * today. `employee_shifts` history is not consulted, so a range spanning a
 * shift change applies the current shift to earlier dates as well.
 */

interface CalculateReportRowsInput {
  /** Inclusive range bounds, `YYYY-MM-DD`. */
  from: string;
  to: string;
  employees: AttendanceEmployee[];
  punches: AttendancePunch[];
  /** Keyed by `employeeId|attendanceDate`, same shape the monthly path uses. */
  waivers?: Map<string, boolean>;
  leaves?: AttendanceLeave[];
  publicHolidays?: { dateFrom: string; dateTo: string }[];
  /**
   * When false, Friday/Saturday dates are skipped entirely (no rows are
   * generated for them). Defaults to true. Uses the same Libya weekend
   * definition as the daily calculator.
   */
  includeWeekends?: boolean;
}

/** Every calendar day in `[from, to]`, inclusive, as `YYYY-MM-DD` strings. */
export function enumerateDates(from: string, to: string): string[] {
  const dates: string[] = [];
  const cursor = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);

  while (cursor <= end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
}

function toReportRow(row: DailyAttendanceRow, date: string): ReportAttendanceRow {
  let { actualMinutes, missingMinutes } = row;

  // The daily row leaves actual/missing null on days without a complete punch
  // pair. The monthly report materializes the discount for exactly these
  // cases, so the export applies the same documented rules at day level:
  //   ABSENT (unwaived):        actual = 0, missing = required
  //   MISSING_IN / MISSING_OUT: actual = 0, missing = required (unwaived)
  // Waived days never reach here as ABSENT/MISSING_* - the daily calculator
  // already rewrote them to PRESENT with actual = required, missing = 0.
  // IN_PROGRESS/PENDING/WEEKEND/NO_SHIFT/PUBLIC_HOLIDAY keep nulls: the day
  // is ongoing or non-working, so no discount is claimed.
  if (
    (row.status === "ABSENT" ||
      row.status === "MISSING_IN" ||
      row.status === "MISSING_OUT") &&
    row.requiredMinutes !== null
  ) {
    actualMinutes = 0;
    missingMinutes = row.requiredMinutes;
  }

  return {
    employeeId: row.employeeId,
    fullName: row.fullName,
    date,
    status: row.status,
    checkIn: row.checkIn,
    checkOut: row.checkOut,
    // First Punch-In Time is the first IN punch - identical to checkIn.
    // The calculator exposes HH:mm only, so no separate punch math runs here.
    firstPunchIn: row.checkIn,
    scheduledIn: row.scheduledIn,
    lateMinutes: row.lateMinutes,
    requiredMinutes: row.requiredMinutes,
    actualMinutes,
    missingMinutes,
  };
}

/**
 * Builds one row per employee per date for the range.
 *
 * `calculateDailyAttendance` is invoked once per calendar day with the full
 * selected employee set, so employees with no punches still get a row for
 * every eligible day (PENDING/ABSENT/WEEKEND/NO_SHIFT/etc. as usual).
 * Employees hired after a date are excluded for that date by the calculator
 * itself.
 */
export function calculateReportRows({
  from,
  to,
  employees,
  punches,
  waivers,
  leaves,
  publicHolidays,
  includeWeekends = true,
}: CalculateReportRowsInput): ReportAttendanceRow[] {
  const today = getLibyaToday();
  const rows: ReportAttendanceRow[] = [];

  for (const date of enumerateDates(from, to)) {
    // Future dates are excluded, matching the monthly report's behavior.
    if (date > today) continue;

    // Weekend exclusion happens before any calculation runs.
    if (!includeWeekends && isWeekend(date)) continue;

    const daily = calculateDailyAttendance({
      date,
      employees,
      punches,
      waivers,
      leaves,
      publicHolidays,
    });

    for (const row of daily) {
      rows.push(toReportRow(row, date));
    }
  }

  // Stable employee-major ordering for readable exports.
  rows.sort(
    (a, b) =>
      a.employeeId - b.employeeId || a.date.localeCompare(b.date),
  );

  return rows;
}
