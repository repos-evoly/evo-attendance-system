import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for the employee.shift_id pointer sync that runs inside the same
 * transaction as shift-assignment writes. `employee_shifts` stays the source
 * of truth; `employee.shift_id` must mirror the assignment effective today.
 *
 * The Prisma client is mocked: `$transaction` invokes the callback with a fake
 * transaction client whose employeeShift/employee delegates are spies.
 */
vi.mock("@/server/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
  },
}));

import { prisma } from "@/server/prisma";
import {
  createShiftAssignmentRecord,
  updateShiftAssignmentRecord,
} from "./shift-assignment.repository";

const mockTransaction = vi.mocked(prisma.$transaction);

interface FakeTx {
  employeeShift: {
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    findUnique: ReturnType<typeof vi.fn>;
    findFirst: ReturnType<typeof vi.fn>;
  };
  employee: {
    update: ReturnType<typeof vi.fn>;
  };
}

let tx: FakeTx;

/** Row shape expected by toRecord (includes employee + shift). */
function assignmentRow(overrides: Record<string, unknown> = {}) {
  return {
    id: BigInt(10),
    employeeId: 5,
    shiftId: 2,
    startDate: new Date("2026-12-01T00:00:00.000Z"),
    endDate: null,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    employee: { fullName: "Alice Smith", isActive: true },
    shift: {
      name: "Morning Shift",
      timeIn: new Date("1970-01-01T09:00:00.000Z"),
      timeOut: new Date("1970-01-01T15:00:00.000Z"),
      allowanceMinutes: 15,
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();

  tx = {
    employeeShift: {
      create: vi.fn().mockResolvedValue(assignmentRow()),
      update: vi.fn().mockResolvedValue(assignmentRow()),
      findUnique: vi.fn().mockResolvedValue({ employeeId: 5 }),
      // Default: an assignment covering today exists with shiftId 2.
      findFirst: vi.fn().mockResolvedValue({ shiftId: 2 }),
    },
    employee: {
      update: vi.fn().mockResolvedValue({}),
    },
  };

  mockTransaction.mockImplementation(((callback: (t: FakeTx) => Promise<unknown>) =>
    callback(tx)) as never);
});

describe("createShiftAssignmentRecord pointer sync", () => {
  it("sets employee.shift_id to the effective assignment's shift", async () => {
    tx.employeeShift.findFirst.mockResolvedValue({ shiftId: 2 });

    await createShiftAssignmentRecord({
      employeeId: 5,
      shiftId: 2,
      startDate: "2026-12-01",
      endDate: null,
    });

    expect(tx.employeeShift.create).toHaveBeenCalledTimes(1);
    expect(tx.employeeShift.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          employeeId: 5,
          startDate: { lte: expect.any(Date) },
          OR: [{ endDate: null }, { endDate: { gte: expect.any(Date) } }],
        }),
      }),
    );
    expect(tx.employee.update).toHaveBeenCalledWith({
      where: { employeeId: 5 },
      data: { shiftId: 2 },
    });
  });

  it("clears employee.shift_id when no assignment is effective today", async () => {
    tx.employeeShift.findFirst.mockResolvedValue(null);

    await createShiftAssignmentRecord({
      employeeId: 5,
      shiftId: 2,
      // Future-dated assignment: not effective today.
      startDate: "2099-01-01",
      endDate: null,
    });

    expect(tx.employee.update).toHaveBeenCalledWith({
      where: { employeeId: 5 },
      data: { shiftId: null },
    });
  });
});

describe("updateShiftAssignmentRecord pointer sync", () => {
  it("recomputes the pointer after updating an assignment", async () => {
    tx.employeeShift.findFirst.mockResolvedValue({ shiftId: 3 });

    await updateShiftAssignmentRecord(BigInt(10), { shiftId: 3 });

    expect(tx.employeeShift.findUnique).toHaveBeenCalledWith({
      where: { id: BigInt(10) },
      select: { employeeId: true },
    });
    expect(tx.employee.update).toHaveBeenCalledWith({
      where: { employeeId: 5 },
      data: { shiftId: 3 },
    });
  });

  it("clears the pointer when the updated assignment no longer covers today", async () => {
    // e.g. endDate moved into the past -> nothing effective today.
    tx.employeeShift.findFirst.mockResolvedValue(null);

    await updateShiftAssignmentRecord(BigInt(10), { endDate: "2020-01-01" });

    expect(tx.employee.update).toHaveBeenCalledWith({
      where: { employeeId: 5 },
      data: { shiftId: null },
    });
  });
});
