import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma, type Employee } from "@prisma/client";

/**
 * The service owns employee validation and update semantics, so the
 * repository and Prisma client are mocked: no database connection is
 * required and the assertions stay focused on the update rules.
 */
vi.mock("@/server/prisma", () => ({
  prisma: {
    employee: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("./employee.repository", () => ({
  createEmployee: vi.fn(),
  findAllEmployees: vi.fn(),
  updateEmployeeRecord: vi.fn(),
}));

import { updateEmployeeRecord } from "./employee.repository";
import { updateEmployee } from "./employee.service";

const mockUpdate = vi.mocked(updateEmployeeRecord);

function employee(overrides: Partial<Employee> = {}): Employee {
  return {
    employeeId: 18,
    fullName: "ساري محمد",
    department: "Operations",
    jobTitle: "Technician",
    phone: "0500000000",
    hireDate: new Date("2024-01-15T00:00:00.000Z"),
    isActive: true,
    createdAt: new Date("2024-01-01T00:00:00.000Z"),
    updatedAt: new Date("2024-01-01T00:00:00.000Z"),
    shiftId: null,
    ...overrides,
  } as Employee;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("updateEmployee success", () => {
  it("updates the editable fields and returns the employee", async () => {
    mockUpdate.mockResolvedValue(employee({ fullName: "Sara Mohamed" }));

    const result = await updateEmployee(18, {
      fullName: "  Sara Mohamed  ",
      department: "HR",
      jobTitle: "Supervisor",
      phone: "0511111111",
      hireDate: "2024-02-01",
      isActive: false,
    });

    expect(result.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(18, {
      fullName: "Sara Mohamed",
      department: "HR",
      jobTitle: "Supervisor",
      phone: "0511111111",
      hireDate: new Date("2024-02-01"),
      isActive: false,
    });
  });

  it("cannot change the employee ID: it is the lookup key, never update data", async () => {
    mockUpdate.mockResolvedValue(employee());

    // Even if a caller smuggles employeeId into the input object it is not
    // part of UpdateEmployeeInput and cannot reach the update data.
    const input = {
      fullName: "Sara Mohamed",
      employeeId: 999,
      shiftId: 5,
    } as never;

    await updateEmployee(18, input);

    const [, data] = mockUpdate.mock.calls[0]!;
    expect(data).not.toHaveProperty("employeeId");
    expect(data).not.toHaveProperty("shiftId");
    expect(data).toEqual({ fullName: "Sara Mohamed" });
  });

  it("leaves omitted optional fields unchanged", async () => {
    mockUpdate.mockResolvedValue(employee());

    const result = await updateEmployee(18, { fullName: "Sara Mohamed" });

    expect(result.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(18, { fullName: "Sara Mohamed" });
  });

  it("clears text fields and hire date when empty values are sent", async () => {
    mockUpdate.mockResolvedValue(employee());

    const result = await updateEmployee(18, {
      fullName: "Sara Mohamed",
      department: "",
      jobTitle: "   ",
      phone: "",
      hireDate: null,
    });

    expect(result.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(18, {
      fullName: "Sara Mohamed",
      department: null,
      jobTitle: null,
      phone: null,
      hireDate: null,
    });
  });
});

describe("updateEmployee validation", () => {
  it("rejects a missing or blank full name", async () => {
    for (const fullName of ["", "   ", 42 as never]) {
      const result = await updateEmployee(18, { fullName });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe("INVALID_FULL_NAME");
    }
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("rejects over-length optional fields", async () => {
    const result = await updateEmployee(18, {
      fullName: "Sara",
      department: "x".repeat(101),
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_DEPARTMENT");
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("rejects an invalid hire date", async () => {
    const result = await updateEmployee(18, {
      fullName: "Sara",
      hireDate: "not-a-date",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_HIRE_DATE");
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("rejects a non-boolean employment status", async () => {
    const result = await updateEmployee(18, {
      fullName: "Sara",
      isActive: "yes" as never,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_IS_ACTIVE");
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("rejects an invalid employee ID", async () => {
    for (const id of [0, -3, 1.5, Number.NaN]) {
      const result = await updateEmployee(id, { fullName: "Sara" });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe("INVALID_EMPLOYEE_ID");
    }
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});

describe("updateEmployee not found", () => {
  it("maps Prisma P2025 to NOT_FOUND", async () => {
    mockUpdate.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Record to update not found.", {
        code: "P2025",
        clientVersion: "6.0.0",
      }),
    );

    const result = await updateEmployee(999, { fullName: "Sara" });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("NOT_FOUND");
      expect(result.error.message).toBe("Employee not found.");
    }
  });
});
