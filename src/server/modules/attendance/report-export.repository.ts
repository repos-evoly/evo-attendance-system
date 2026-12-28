import { prisma } from "@/server/prisma";
import type {
  AttendanceEmployee,
  AttendanceLeave,
  AttendancePunch,
  AttendanceWaiver,
} from "./attendance.repository";

/**
 * Read-only data access for the flexible attendance report export.
 *
 * Mirrors the queries used by the daily/monthly attendance paths, but over an
 * arbitrary inclusive date range instead of a single day or calendar month.
 * No attendance calculation lives here.
 */

export interface ReportExportSource {
  employees: AttendanceEmployee[];
  punches: AttendancePunch[];
}

/**
 * Active employees with their currently assigned shift - the same projection
 * `getMonthlyAttendanceSource` uses. `employee.shift_id` is the pointer kept
 * in sync with the assignment covering today, so historical shift changes are
 * not reflected (same limitation as the existing reports).
 */
export async function getReportEmployees(): Promise<AttendanceEmployee[]> {
  return prisma.$queryRaw<AttendanceEmployee[]>`
    SELECT
      e.employee_id AS "employeeId",
      e.full_name AS "fullName",
      e.shift_id AS "shiftId",
      s.name AS "shiftName",
      TO_CHAR(s.time_in, 'HH24:MI:SS') AS "timeIn",
      TO_CHAR(s.time_out, 'HH24:MI:SS') AS "timeOut",
      s.allowance_minutes AS "allowanceMinutes",
      TO_CHAR(e.hire_date, 'YYYY-MM-DD') AS "hireDate"
    FROM employee e
    LEFT JOIN shifts s ON s.shift_id = e.shift_id
    WHERE e.is_active = TRUE
    ORDER BY e.employee_id ASC
  `;
}

/**
 * Raw device punches whose local timestamp falls inside `[from, to]`
 * (both inclusive calendar days). `punched_at_local` stores Libya wall-clock
 * time, so plain date bounds are correct - no timezone conversion is applied.
 */
export async function getReportPunches(
  from: string,
  to: string,
): Promise<AttendancePunch[]> {
  return prisma.$queryRaw<AttendancePunch[]>`
    SELECT
      device_user_id AS "deviceUserId",
      TO_CHAR(punched_at_local, 'YYYY-MM-DD HH24:MI:SS.US') AS "punchedAtLocal",
      punch_type AS "punchType"
    FROM device_punches
    WHERE punched_at_local >= CAST(${from} AS DATE)
      AND punched_at_local < CAST(${to} AS DATE) + INTERVAL '1 day'
    ORDER BY punched_at_local ASC
  `;
}

/**
 * Stored waiver flags (`attendance.waiver`) for employee/days inside the
 * range. Same source the monthly calculator reads, widened to arbitrary
 * bounds. The `attendance` table is only used for this flag - never as the
 * punch source.
 */
export async function getReportWaivers(
  from: string,
  to: string,
): Promise<AttendanceWaiver[]> {
  return prisma.$queryRaw<AttendanceWaiver[]>`
    SELECT
      employee_id AS "employeeId",
      TO_CHAR(attendance_date, 'YYYY-MM-DD') AS "attendanceDate",
      waiver
    FROM attendance
    WHERE attendance_date >= CAST(${from} AS DATE)
      AND attendance_date <= CAST(${to} AS DATE)
    ORDER BY employee_id, attendance_date
  `;
}

export type { AttendanceEmployee, AttendanceLeave, AttendancePunch, AttendanceWaiver };
