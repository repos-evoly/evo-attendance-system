import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getReportEmployees,
  getReportPunches,
  getReportWaivers,
} from "./report-export.repository";
import { getLeaveDetailsForRange } from "../leave/leave.repository";
import { getPublicHolidaysForRange } from "../public-holiday/public-holiday.repository";
import type { AttendanceEmployee } from "./attendance.repository";
import {
  buildReportExport,
  parseReportExportParams,
} from "./report-export.service";
import { REPORT_COLUMN_KEYS } from "@/types/attendance/report-export.types";

/**
 * Repository layer is mocked; the real calculators run so the tests verify
 * the wiring (range -> source data -> daily calculation -> report rows).
 */
vi.mock("./report-export.repository", () => ({
  getReportEmployees: vi.fn(),
  getReportPunches: vi.fn(),
  getReportWaivers: vi.fn(),
}));

vi.mock("../leave/leave.repository", () => ({
  getLeaveDetailsForRange: vi.fn(),
}));

vi.mock("../public-holiday/public-holiday.repository", () => ({
  getPublicHolidaysForRange: vi.fn(),
}));

const mockEmployees = vi.mocked(getReportEmployees);
const mockPunches = vi.mocked(getReportPunches);
const mockWaivers = vi.mocked(getReportWaivers);
const mockLeaves = vi.mocked(getLeaveDetailsForRange);
const mockHolidays = vi.mocked(getPublicHolidaysForRange);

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

const otherEmployee: AttendanceEmployee = {
  ...employee,
  employeeId: 2,
  fullName: "Other Employee",
};

const ALL_COLUMNS = REPORT_COLUMN_KEYS.join(",");

function params(search: string) {
  return new URLSearchParams(search);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEmployees.mockResolvedValue([employee, otherEmployee]);
  mockPunches.mockResolvedValue([]);
  mockWaivers.mockResolvedValue([]);
  mockLeaves.mockResolvedValue([]);
  mockHolidays.mockResolvedValue([]);
});

describe("parseReportExportParams", () => {
  it("accepts a valid single-day request", () => {
    const result = parseReportExportParams(
      params(`from=2020-01-06&to=2020-01-06&columns=${ALL_COLUMNS}&format=xlsx`),
    );

    expect(result).toMatchObject({
      ok: true,
      params: {
        from: "2020-01-06",
        to: "2020-01-06",
        format: "xlsx",
        columns: REPORT_COLUMN_KEYS,
      },
    });
  });

  it("rejects a missing or malformed date", () => {
    for (const search of [
      `to=2020-01-06&columns=${ALL_COLUMNS}&format=xlsx`,
      `from=2020-13-01&to=2020-13-02&columns=${ALL_COLUMNS}&format=xlsx`,
      `from=06/01/2020&to=2020-01-06&columns=${ALL_COLUMNS}&format=xlsx`,
      `from=2020-01-06&to=2020-02-30&columns=${ALL_COLUMNS}&format=xlsx`,
    ]) {
      expect(parseReportExportParams(params(search)).ok).toBe(false);
    }
  });

  it("rejects an inverted range", () => {
    const result = parseReportExportParams(
      params(`from=2020-02-01&to=2020-01-01&columns=${ALL_COLUMNS}&format=pdf`),
    );

    expect(result.ok).toBe(false);
  });

  it("rejects ranges longer than 366 days", () => {
    const result = parseReportExportParams(
      params(`from=2019-01-01&to=2020-01-02&columns=${ALL_COLUMNS}&format=pdf`),
    );

    expect(result).toMatchObject({ ok: false });
    expect((result as { message: string }).message).toContain("366");
  });

  it("accepts a 366-day range", () => {
    const result = parseReportExportParams(
      params(`from=2019-01-01&to=2020-01-01&columns=${ALL_COLUMNS}&format=pdf`),
    );

    expect(result.ok).toBe(true);
  });

  it("rejects unknown or empty column selections", () => {
    expect(
      parseReportExportParams(
        params("from=2020-01-06&to=2020-01-06&columns=bogus&format=xlsx"),
      ).ok,
    ).toBe(false);

    expect(
      parseReportExportParams(
        params("from=2020-01-06&to=2020-01-06&columns=&format=xlsx"),
      ).ok,
    ).toBe(false);

    expect(
      parseReportExportParams(
        params("from=2020-01-06&to=2020-01-06&format=xlsx"),
      ).ok,
    ).toBe(false);
  });

  it("rejects an unknown format", () => {
    expect(
      parseReportExportParams(
        params(`from=2020-01-06&to=2020-01-06&columns=${ALL_COLUMNS}&format=csv`),
      ).ok,
    ).toBe(false);
  });

  it("parses and dedupes employeeIds", () => {
    const result = parseReportExportParams(
      params(
        `from=2020-01-06&to=2020-01-06&columns=${ALL_COLUMNS}&format=xlsx&employeeIds=1,2,1`,
      ),
    );

    expect(result).toMatchObject({
      ok: true,
      params: { employeeIds: [1, 2] },
    });
  });

  it("defaults includeWeekends to true and parses explicit values", () => {
    const base = `from=2020-01-06&to=2020-01-06&columns=${ALL_COLUMNS}&format=xlsx`;

    for (const [extra, expected] of [
      ["", true],
      ["&includeWeekends=true", true],
      ["&includeWeekends=1", true],
      ["&includeWeekends=false", false],
      ["&includeWeekends=0", false],
    ] as const) {
      const result = parseReportExportParams(params(base + extra));

      expect(result.ok).toBe(true);
      expect(
        result.ok ? result.params.includeWeekends : undefined,
      ).toBe(expected);
    }
  });

  it("rejects malformed employeeIds", () => {
    for (const ids of ["abc", "1,,2", "-3", "1.5"]) {
      expect(
        parseReportExportParams(
          params(
            `from=2020-01-06&to=2020-01-06&columns=${ALL_COLUMNS}&format=xlsx&employeeIds=${ids}`,
          ),
        ).ok,
      ).toBe(false);
    }
  });
});

describe("buildReportExport", () => {
  const columns = ["employeeId", "fullName", "date", "status"] as const;

  it("returns rows for all employees when none are specified", async () => {
    const result = await buildReportExport({
      from: "2020-01-06",
      to: "2020-01-06",
      columns: [...columns],
      format: "xlsx",
    });

    expect(result.rows).toHaveLength(2);
    expect(result.meta.employeeCount).toBe(2);
    expect(result.meta.rowCount).toBe(2);
  });

  it("restricts rows to the selected employeeIds", async () => {
    const result = await buildReportExport({
      from: "2020-01-06",
      to: "2020-01-06",
      employeeIds: [2],
      columns: [...columns],
      format: "xlsx",
    });

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      employeeId: 2,
      fullName: "Other Employee",
    });
    expect(result.meta.employeeCount).toBe(1);
  });

  it("produces no rows for unknown employeeIds", async () => {
    const result = await buildReportExport({
      from: "2020-01-06",
      to: "2020-01-06",
      employeeIds: [999],
      columns: [...columns],
      format: "xlsx",
    });

    expect(result.rows).toHaveLength(0);
    expect(result.meta.employeeCount).toBe(0);
  });

  it("loads punches, waivers, leaves and holidays for the range", async () => {
    await buildReportExport({
      from: "2020-01-06",
      to: "2020-01-10",
      columns: [...columns],
      format: "pdf",
    });

    expect(mockPunches).toHaveBeenCalledWith("2020-01-06", "2020-01-10");
    expect(mockWaivers).toHaveBeenCalledWith("2020-01-06", "2020-01-10");
    expect(mockLeaves).toHaveBeenCalledWith("2020-01-06", "2020-01-10");
    expect(mockHolidays).toHaveBeenCalledWith("2020-01-06", "2020-01-10");
  });

  it("excludes weekends for both formats when includeWeekends is false", async () => {
    // 2020-01-02 Thursday .. 2020-01-05 Sunday.
    for (const format of ["xlsx", "pdf"] as const) {
      const result = await buildReportExport({
        from: "2020-01-02",
        to: "2020-01-05",
        columns: [...columns],
        format,
        includeWeekends: false,
      });

      expect(result.rows.map((row) => row.date)).toEqual([
        "2020-01-02",
        "2020-01-05",
        "2020-01-02",
        "2020-01-05",
      ]);
      expect(result.rows.every((row) => row.status !== "WEEKEND")).toBe(true);
    }
  });

  it("includes weekend rows by default", async () => {
    const result = await buildReportExport({
      from: "2020-01-03",
      to: "2020-01-04",
      columns: [...columns],
      format: "xlsx",
    });

    // 2 employees x Fri + Sat.
    expect(result.rows).toHaveLength(4);
    expect(result.rows.every((row) => row.status === "WEEKEND")).toBe(true);
  });

  it("excludes employees missing from the active-employee source", async () => {
    // The repository only returns active employees (is_active = TRUE, same
    // filter as the daily/monthly reports). An inactive or unknown ID is
    // validated against that list and produces no rows.
    mockEmployees.mockResolvedValue([employee]);

    const result = await buildReportExport({
      from: "2020-01-06",
      to: "2020-01-06",
      employeeIds: [1, 2, 999],
      columns: [...columns],
      format: "xlsx",
    });

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ employeeId: 1 });
    expect(result.meta.employeeCount).toBe(1);
  });

  it("keeps null minutes null instead of inventing values", async () => {
    const result = await buildReportExport({
      from: "2020-01-03", // Friday - weekend
      to: "2020-01-03",
      columns: [...columns],
      format: "xlsx",
    });

    expect(result.rows[0]).toMatchObject({
      status: "WEEKEND",
      actualMinutes: null,
      missingMinutes: null,
    });
  });
});
