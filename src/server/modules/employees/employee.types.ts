import type { Employee } from "@prisma/client";

export type CreateEmployeeErrorCode =
  | "INVALID_EMPLOYEE_ID"
  | "INVALID_FULL_NAME"
  | "INVALID_DEPARTMENT"
  | "INVALID_JOB_TITLE"
  | "INVALID_PHONE"
  | "INVALID_HIRE_DATE"
  | "DUPLICATE_EMPLOYEE_ID";

export interface CreateEmployeeError {
  code: CreateEmployeeErrorCode;
  message: string;
}

export interface CreateEmployeeInput {
  employeeId: number;
  fullName: string;
  department?: string;
  jobTitle?: string;
  phone?: string;
  /** ISO date string (YYYY-MM-DD) or null when not provided. */
  hireDate?: string | null;
}

export type CreateEmployeeResult =
  | { ok: true; employee: Employee }
  | { ok: false; error: CreateEmployeeError };

export type UpdateEmployeeErrorCode =
  | "INVALID_EMPLOYEE_ID"
  | "INVALID_FULL_NAME"
  | "INVALID_DEPARTMENT"
  | "INVALID_JOB_TITLE"
  | "INVALID_PHONE"
  | "INVALID_HIRE_DATE"
  | "INVALID_IS_ACTIVE"
  | "NOT_FOUND";

export interface UpdateEmployeeError {
  code: UpdateEmployeeErrorCode;
  message: string;
}

/**
 * Editable employee fields. `employeeId` is intentionally absent: it is the
 * primary key (device PIN) and can never be changed through an update.
 * Optional fields use PATCH semantics: `undefined` leaves the column
 * unchanged, while an empty string clears a text column to NULL.
 */
export interface UpdateEmployeeInput {
  fullName: string;
  department?: string;
  jobTitle?: string;
  phone?: string;
  /** ISO date string, empty string or null clears the column, undefined keeps it. */
  hireDate?: string | null;
  isActive?: boolean;
}

export type UpdateEmployeeResult =
  | { ok: true; employee: Employee }
  | { ok: false; error: UpdateEmployeeError };
