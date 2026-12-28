import { describe, expect, it } from "vitest";
import {
  calculateReportRows,
  enumerateDates,
} from "./report-export.calculator";
import { calculateDailyAttendance } from "./attendance.calculator";
import type {
  AttendanceEmployee,
  AttendanceLeave,
  AttendancePunch,
} from "./attendance.repository";

/**
 * Date-range report tests. All fixture dates are in 2020-01, safely in the
 * past, so the Libya-today cutoff never interferes.
 * (2020-01-01 is a Wednesday; 2020-01-03 Friday, 2020-01-04 Saturday.)
 */

const employee: AttendanceEmployee = {
  employeeId: 1,
  fullName: "Test Employee",
  shiftId: 1,
  shiftName: "Morning Shift",
  timeIn: "09:00:00",
  timeOut: "15:00:00",
  allowanceMinutes: 15,
  hireDate: "2019-01-01",
};

const secondEmployee: AttendanceEmployee = {
  employeeId: 2,
  fullName: "Second Employee",
  shiftId: 1,
  shiftName: "Morning Shift",
  timeIn: "09:00:00",
  timeOut: "15:00:00",
  allowanceMinutes: 15,
  hireDate: "2019-01-01",
};

function punch(
  deviceUserId: string,
  punchedAtLocal: string,
  punchType: number,
): AttendancePunch {
  return { deviceUserId, punchedAtLocal, punchType };
}

const baseInput = {
  employees: [employee],
  punches: [] as AttendancePunch[],
};

describe("enumerateDates", () => {
  it("returns a single day for an identical range", () => {
    expect(enumerateDates("2020-01-10", "2020-01-10")).toEqual(["2020-01-10"]);
  });

  it("enumerates an inclusive week", () => {
    expect(enumerateDates("2020-01-06", "2020-01-12")).toEqual([
      "2020-01-06",
      "2020-01-07",
      "2020-01-08",
      "2020-01-09",
      "2020-01-10",
      "2020-01-11",
      "2020-01-12",
    ]);
  });

  it("crosses month boundaries", () => {
    expect(enumerateDates("2020-01-30", "2020-02-02")).toEqual([
      "2020-01-30",
      "2020-01-31",
      "2020-02-01",
      "2020-02-02",
    ]);
  });
});

describe("calculateReportRows", () => {
  it("produces one row per employee per date in the range", () => {
    const rows = calculateReportRows({
      ...baseInput,
      from: "2020-01-06",
      to: "2020-01-08",
    });

    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.date)).toEqual([
      "2020-01-06",
      "2020-01-07",
      "2020-01-08",
    ]);
  });

  it("supports a single-day report", () => {
    const rows = calculateReportRows({
      ...baseInput,
      from: "2020-01-06",
      to: "2020-01-06",
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      employeeId: 1,
      date: "2020-01-06",
      status: "ABSENT",
    });
  });

  it("uses first IN and last OUT when a day has multiple punches", () => {
    const rows = calculateReportRows({
      ...baseInput,
      from: "2020-01-06",
      to: "2020-01-06",
      punches: [
        punch("1", "2020-01-06 08:50:00", 0), // early IN - ignored for check-in? no: first IN wins
        punch("1", "2020-01-06 09:05:00", 0), // second IN
        punch("1", "2020-01-06 12:00:00", 1), // mid OUT - not last
        punch("1", "2020-01-06 15:10:00", 1), // last OUT
      ],
    });

    expect(rows[0]).toMatchObject({
      checkIn: "08:50",
      checkOut: "15:10",
      firstPunchIn: "08:50",
      status: "PRESENT",
    });
  });

  it("marks employees with no punches as ABSENT on past weekdays", () => {
    const rows = calculateReportRows({
      employees: [employee, secondEmployee],
      punches: [],
      from: "2020-01-06",
      to: "2020-01-06",
    });

    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.status === "ABSENT")).toBe(true);
  });

  it("reports the full required duration as discount on ABSENT days", () => {
    const rows = calculateReportRows({
      ...baseInput,
      from: "2020-01-06",
      to: "2020-01-06",
    });

    // Mirrors the monthly aggregation rule: unwaived ABSENT contributes
    // actual = 0 and missing = required.
    expect(rows[0]).toMatchObject({
      status: "ABSENT",
      actualMinutes: 0,
      missingMinutes: 360,
      requiredMinutes: 360,
    });
  });

  it("reports the full required duration as discount on MISSING_OUT days", () => {
    const rows = calculateReportRows({
      ...baseInput,
      from: "2020-01-06",
      to: "2020-01-06",
      punches: [punch("1", "2020-01-06 09:05:00", 0)], // IN only, day closed
    });

    expect(rows[0]).toMatchObject({
      status: "MISSING_OUT",
      actualMinutes: 0,
      missingMinutes: 360,
    });
  });

  it("reports WEEKEND on Fridays and Saturdays", () => {
    const rows = calculateReportRows({
      ...baseInput,
      from: "2020-01-03",
      to: "2020-01-04",
    });

    expect(rows.map((row) => row.status)).toEqual(["WEEKEND", "WEEKEND"]);
    // The daily calculator still reports the scheduled duration as required
    // on weekends; only actual/missing stay null without punches.
    expect(rows[0]!.requiredMinutes).toBe(360);
    expect(rows[0]!.actualMinutes).toBeNull();
    expect(rows[0]!.missingMinutes).toBeNull();
  });

  it("excludes Fridays and Saturdays when includeWeekends is false", () => {
    // 2020-01-02 Thursday .. 2020-01-05 Sunday; Jan 3 = Friday, Jan 4 = Saturday.
    const rows = calculateReportRows({
      ...baseInput,
      from: "2020-01-02",
      to: "2020-01-05",
      includeWeekends: false,
    });

    expect(rows.map((row) => row.date)).toEqual([
      "2020-01-02",
      "2020-01-05",
    ]);
    expect(rows.every((row) => row.status !== "WEEKEND")).toBe(true);
  });

  it("keeps weekend rows by default and when includeWeekends is true", () => {
    const input = {
      ...baseInput,
      from: "2020-01-03",
      to: "2020-01-04",
    };

    for (const includeWeekends of [undefined, true]) {
      const rows = calculateReportRows({ ...input, includeWeekends });

      expect(rows.map((row) => row.status)).toEqual(["WEEKEND", "WEEKEND"]);
    }
  });

  it("leaves weekday calculations unchanged when weekends are excluded", () => {
    const punches = [
      punch("1", "2020-01-02 09:20:00", 0),
      punch("1", "2020-01-02 15:05:00", 1),
    ];

    const withWeekends = calculateReportRows({
      ...baseInput,
      punches,
      from: "2020-01-02",
      to: "2020-01-05",
    });
    const withoutWeekends = calculateReportRows({
      ...baseInput,
      punches,
      from: "2020-01-02",
      to: "2020-01-05",
      includeWeekends: false,
    });

    const weekdayWith = withWeekends.filter((row) => row.date <= "2020-01-02" || row.date >= "2020-01-05");
    expect(withoutWeekends).toEqual(weekdayWith);
    expect(withoutWeekends[0]).toMatchObject({
      date: "2020-01-02",
      status: "LATE",
      lateMinutes: 20,
    });
  });

  it("applies a stored waiver to an absent day", () => {
    const waivers = new Map([["1|2020-01-06", true]]);

    const rows = calculateReportRows({
      ...baseInput,
      from: "2020-01-06",
      to: "2020-01-06",
      waivers,
    });

    expect(rows[0]).toMatchObject({
      status: "PRESENT",
      actualMinutes: 360,
      missingMinutes: 0,
      lateMinutes: 0,
    });
  });

  it("reports LEAVE for approved leave days", () => {
    const leaves: AttendanceLeave[] = [
      {
        employeeId: 1,
        dateFrom: "2020-01-06",
        dateTo: "2020-01-07",
        leaveType: "VACATION",
      },
    ];

    const rows = calculateReportRows({
      ...baseInput,
      from: "2020-01-06",
      to: "2020-01-07",
      leaves,
    });

    expect(rows.map((row) => row.status)).toEqual(["LEAVE", "LEAVE"]);
    expect(rows[0]!.requiredMinutes).toBe(0);
  });

  it("reports PUBLIC_HOLIDAY inside a holiday period", () => {
    const rows = calculateReportRows({
      ...baseInput,
      from: "2020-01-06",
      to: "2020-01-06",
      publicHolidays: [{ dateFrom: "2020-01-01", dateTo: "2020-01-31" }],
    });

    expect(rows[0]!.status).toBe("PUBLIC_HOLIDAY");
  });

  it("excludes dates after today in Libya time", () => {
    const rows = calculateReportRows({
      ...baseInput,
      from: "2999-01-01",
      to: "2999-01-31",
    });

    expect(rows).toHaveLength(0);
  });

  it("produces values identical to calculateDailyAttendance", () => {
    const punches = [
      punch("1", "2020-01-06 09:20:00", 0),
      punch("1", "2020-01-06 15:05:00", 1),
    ];

    const rows = calculateReportRows({
      ...baseInput,
      punches,
      from: "2020-01-06",
      to: "2020-01-06",
    });

    const daily = calculateDailyAttendance({
      date: "2020-01-06",
      employees: [employee],
      punches,
    })[0]!;

    expect(rows[0]).toMatchObject({
      status: daily.status,
      checkIn: daily.checkIn,
      checkOut: daily.checkOut,
      lateMinutes: daily.lateMinutes,
      requiredMinutes: daily.requiredMinutes,
      actualMinutes: daily.actualMinutes,
      missingMinutes: daily.missingMinutes,
    });
    expect(rows[0]!.status).toBe("LATE");
    expect(rows[0]!.lateMinutes).toBe(20);
  });

  it("keeps rows sorted by employee then date", () => {
    const rows = calculateReportRows({
      employees: [secondEmployee, employee],
      punches: [],
      from: "2020-01-06",
      to: "2020-01-07",
    });

    expect(rows.map((row) => `${row.employeeId}:${row.date}`)).toEqual([
      "1:2020-01-06",
      "1:2020-01-07",
      "2:2020-01-06",
      "2:2020-01-07",
    ]);
  });
});
