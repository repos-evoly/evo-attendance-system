
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/prisma";
import {
  createEmployee as createEmployeeRecord,
  findAllEmployees,
  updateEmployeeRecord,
} from "./employee.repository";
import type {
  CreateEmployeeInput,
  CreateEmployeeResult,
  UpdateEmployeeInput,
  UpdateEmployeeResult,
} from "./employee.types";

/** Bounds mirroring the `employee` varchar columns. */
const MAX_FULL_NAME_LENGTH = 150;
const MAX_DEPARTMENT_LENGTH = 100;
const MAX_JOB_TITLE_LENGTH = 100;
const MAX_PHONE_LENGTH = 30;
/** PostgreSQL `employee.employee_id` is a 32-bit integer. */
const MAX_EMPLOYEE_ID = 2147483647;

export async function getEmployees() {
  return findAllEmployees();
}

/** Trims an optional string field; empty becomes null. Enforces max length. */
function optionalText(
  value: string | undefined,
  maxLength: number,
): { ok: true; value: string | null } | { ok: false } {
  if (value === undefined) return { ok: true, value: null };
  const trimmed = value.trim();
  if (trimmed.length === 0) return { ok: true, value: null };
  if (trimmed.length > maxLength) return { ok: false };
  return { ok: true, value: trimmed };
}

/**
 * Creates one employee. `employeeId` doubles as the device PIN, so it must be
 * a positive integer that fits the column; `fullName` is the only other
 * required field. All other columns stay NULL unless explicitly provided.
 */
export async function createEmployee(
  input: CreateEmployeeInput,
): Promise<CreateEmployeeResult> {
  if (
    typeof input.employeeId !== "number" ||
    !Number.isInteger(input.employeeId) ||
    input.employeeId <= 0 ||
    input.employeeId > MAX_EMPLOYEE_ID
  ) {
    return {
      ok: false,
      error: {
        code: "INVALID_EMPLOYEE_ID",
        message: "Provide a positive whole-number employee ID.",
      },
    };
  }

  const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
  if (fullName.length === 0 || fullName.length > MAX_FULL_NAME_LENGTH) {
    return {
      ok: false,
      error: {
        code: "INVALID_FULL_NAME",
        message: `Provide a full name of at most ${MAX_FULL_NAME_LENGTH} characters.`,
      },
    };
  }

  const department = optionalText(input.department, MAX_DEPARTMENT_LENGTH);
  if (!department.ok) {
    return {
      ok: false,
      error: {
        code: "INVALID_DEPARTMENT",
        message: `Department must be at most ${MAX_DEPARTMENT_LENGTH} characters.`,
      },
    };
  }

  const jobTitle = optionalText(input.jobTitle, MAX_JOB_TITLE_LENGTH);
  if (!jobTitle.ok) {
    return {
      ok: false,
      error: {
        code: "INVALID_JOB_TITLE",
        message: `Job title must be at most ${MAX_JOB_TITLE_LENGTH} characters.`,
      },
    };
  }

  const phone = optionalText(input.phone, MAX_PHONE_LENGTH);
  if (!phone.ok) {
    return {
      ok: false,
      error: {
        code: "INVALID_PHONE",
        message: `Phone must be at most ${MAX_PHONE_LENGTH} characters.`,
      },
    };
  }

  let hireDate: Date | null = null;
  if (input.hireDate !== undefined && input.hireDate !== null && input.hireDate !== "") {
    const parsed = new Date(input.hireDate);
    if (Number.isNaN(parsed.getTime())) {
      return {
        ok: false,
        error: {
          code: "INVALID_HIRE_DATE",
          message: "Provide a valid hire date.",
        },
      };
    }
    hireDate = parsed;
  }

  const existing = await prisma.employee.findUnique({
    where: { employeeId: input.employeeId },
    select: { employeeId: true },
  });
  if (existing) {
    return {
      ok: false,
      error: {
        code: "DUPLICATE_EMPLOYEE_ID",
        message: "An employee with this ID already exists.",
      },
    };
  }

  try {
    return {
      ok: true,
      employee: await createEmployeeRecord({
        employeeId: input.employeeId,
        fullName,
        department: department.value,
        jobTitle: jobTitle.value,
        phone: phone.value,
        hireDate,
      }),
    };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        ok: false,
        error: {
          code: "DUPLICATE_EMPLOYEE_ID",
          message: "An employee with this ID already exists.",
        },
      };
    }
    throw error;
  }
}

/**
 * Updates the editable fields of an existing employee. `employeeId` comes
 * from the URL path and is never read from the request body, so it cannot be
 * changed. Optional fields follow PATCH semantics: `undefined` leaves the
 * column unchanged; an empty string clears a text column to NULL; `hireDate`
 * accepts null/empty to clear.
 */
export async function updateEmployee(
  employeeId: number,
  input: UpdateEmployeeInput,
): Promise<UpdateEmployeeResult> {
  if (
    typeof employeeId !== "number" ||
    !Number.isInteger(employeeId) ||
    employeeId <= 0 ||
    employeeId > MAX_EMPLOYEE_ID
  ) {
    return {
      ok: false,
      error: {
        code: "INVALID_EMPLOYEE_ID",
        message: "Provide a positive whole-number employee ID.",
      },
    };
  }

  const fullName = typeof input.fullName === "string" ? input.fullName.trim() : "";
  if (fullName.length === 0 || fullName.length > MAX_FULL_NAME_LENGTH) {
    return {
      ok: false,
      error: {
        code: "INVALID_FULL_NAME",
        message: `Provide a full name of at most ${MAX_FULL_NAME_LENGTH} characters.`,
      },
    };
  }

  const data: Parameters<typeof updateEmployeeRecord>[1] = { fullName };

  if (input.department !== undefined) {
    const department = optionalText(input.department, MAX_DEPARTMENT_LENGTH);
    if (!department.ok) {
      return {
        ok: false,
        error: {
          code: "INVALID_DEPARTMENT",
          message: `Department must be at most ${MAX_DEPARTMENT_LENGTH} characters.`,
        },
      };
    }
    data.department = department.value;
  }

  if (input.jobTitle !== undefined) {
    const jobTitle = optionalText(input.jobTitle, MAX_JOB_TITLE_LENGTH);
    if (!jobTitle.ok) {
      return {
        ok: false,
        error: {
          code: "INVALID_JOB_TITLE",
          message: `Job title must be at most ${MAX_JOB_TITLE_LENGTH} characters.`,
        },
      };
    }
    data.jobTitle = jobTitle.value;
  }

  if (input.phone !== undefined) {
    const phone = optionalText(input.phone, MAX_PHONE_LENGTH);
    if (!phone.ok) {
      return {
        ok: false,
        error: {
          code: "INVALID_PHONE",
          message: `Phone must be at most ${MAX_PHONE_LENGTH} characters.`,
        },
      };
    }
    data.phone = phone.value;
  }

  if (input.hireDate !== undefined) {
    if (input.hireDate === null || input.hireDate === "") {
      data.hireDate = null;
    } else {
      const parsed = new Date(input.hireDate);
      if (Number.isNaN(parsed.getTime())) {
        return {
          ok: false,
          error: {
            code: "INVALID_HIRE_DATE",
            message: "Provide a valid hire date.",
          },
        };
      }
      data.hireDate = parsed;
    }
  }

  if (input.isActive !== undefined) {
    if (typeof input.isActive !== "boolean") {
      return {
        ok: false,
        error: {
          code: "INVALID_IS_ACTIVE",
          message: "Employment status must be a boolean.",
        },
      };
    }
    data.isActive = input.isActive;
  }

  try {
    return { ok: true, employee: await updateEmployeeRecord(employeeId, data) };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return {
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: "Employee not found.",
        },
      };
    }
    throw error;
  }
}
