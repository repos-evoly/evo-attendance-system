"use client";

import { useEffect, useId, useState } from "react";
import { LoaderCircle, Pencil, TriangleAlert, UserPlus } from "lucide-react";
import type { Employee } from "@/types/attendance/employee.types";

/** Values emitted by the dialog on submit, for both create and edit modes. */
export interface EmployeeFormSubmit {
  employeeId: number;
  fullName: string;
  department?: string;
  jobTitle?: string;
  phone?: string;
  hireDate?: string | null;
  isActive: boolean;
}

interface EmployeeFormDialogProps {
  open: boolean;
  isPending: boolean;
  /** Validation or server error shown inside the dialog. */
  error: string | null;
  /** When set, the dialog edits this employee; otherwise it creates one. */
  employee?: Employee | null;
  onCancel: () => void;
  /** Receives the validated employee form payload. */
  onSubmit: (input: EmployeeFormSubmit) => void;
}

const MAX_EMPLOYEE_ID = 2147483647;
const MAX_FULL_NAME_LENGTH = 150;
const MAX_DEPARTMENT_LENGTH = 100;
const MAX_JOB_TITLE_LENGTH = 100;
const MAX_PHONE_LENGTH = 30;

const FIELD_CLASS =
  "mt-1.5 w-full rounded-2xl border border-slate-200 bg-white/80 px-3.5 py-2.5 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:ring-2 focus:ring-violet-300";

export function EmployeeFormDialog({ open, ...props }: EmployeeFormDialogProps) {
  if (!open) return null;

  return <EmployeeFormDialogBody {...props} />;
}

type EmployeeFormDialogBodyProps = Omit<EmployeeFormDialogProps, "open">;

function EmployeeFormDialogBody({
  isPending,
  error,
  employee,
  onCancel,
  onSubmit,
}: EmployeeFormDialogBodyProps) {
  const isEdit = employee != null;

  const [employeeId, setEmployeeId] = useState("");
  const [fullName, setFullName] = useState(employee?.fullName ?? "");
  const [department, setDepartment] = useState(employee?.department ?? "");
  const [jobTitle, setJobTitle] = useState(employee?.jobTitle ?? "");
  const [phone, setPhone] = useState(employee?.phone ?? "");
  const [hireDate, setHireDate] = useState(
    employee?.hireDate ? employee.hireDate.slice(0, 10) : ""
  );
  const [isActive, setIsActive] = useState(employee?.isActive ?? true);

  const fieldId = useId();

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }

    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onCancel]);

  const trimmedName = fullName.trim();
  const parsedId = Number(employeeId);
  const idValid =
    employeeId.trim().length > 0 &&
    /^\d+$/.test(employeeId.trim()) &&
    Number.isSafeInteger(parsedId) &&
    parsedId > 0 &&
    parsedId <= MAX_EMPLOYEE_ID;
  const nameTooLong = trimmedName.length > MAX_FULL_NAME_LENGTH;
  const departmentTooLong = department.trim().length > MAX_DEPARTMENT_LENGTH;
  const jobTitleTooLong = jobTitle.trim().length > MAX_JOB_TITLE_LENGTH;
  const phoneTooLong = phone.trim().length > MAX_PHONE_LENGTH;

  const canSubmit =
    !isPending &&
    (isEdit || idValid) &&
    trimmedName.length > 0 &&
    !nameTooLong &&
    !departmentTooLong &&
    !jobTitleTooLong &&
    !phoneTooLong;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? "Edit employee" : "Create employee"}
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="glass-card max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl p-5"
      >
        <div className="flex items-center gap-2 text-violet-700">
          {isEdit ? <Pencil size={18} /> : <UserPlus size={18} />}
          <h3 className="text-sm font-semibold text-slate-800">
            {isEdit ? "Edit employee" : "Create employee"}
          </h3>
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          {isEdit
            ? "Update the employee's HR details. The employee ID and assigned shift cannot be changed here."
            : "The employee ID should match the device PIN so attendance punches are attributed correctly. Only the ID and full name are required."}
        </p>

        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSubmit) return;

            if (isEdit && employee) {
              onSubmit({
                employeeId: employee.employeeId,
                fullName: trimmedName,
                department: department.trim(),
                jobTitle: jobTitle.trim(),
                phone: phone.trim(),
                hireDate: hireDate || null,
                isActive,
              });
              return;
            }

            onSubmit({
              employeeId: parsedId,
              fullName: trimmedName,
              department: department.trim() || undefined,
              jobTitle: jobTitle.trim() || undefined,
              phone: phone.trim() || undefined,
              hireDate: hireDate || undefined,
              isActive: true,
            });
          }}
        >
          <label
            htmlFor={`${fieldId}-employee-id`}
            className="text-xs font-semibold text-slate-600"
          >
            Employee ID (device PIN)
          </label>
          <input
            id={`${fieldId}-employee-id`}
            type="text"
            inputMode="numeric"
            value={isEdit ? String(employee?.employeeId ?? "") : employeeId}
            onChange={(event) => setEmployeeId(event.target.value)}
            disabled={isEdit}
            autoFocus={!isEdit}
            autoComplete="off"
            placeholder="e.g. 18"
            className={`${FIELD_CLASS} mt-0 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500`}
          />
          {!isEdit && employeeId.trim().length > 0 && !idValid && (
            <p className="text-xs text-rose-600">
              Employee ID must be a positive whole number.
            </p>
          )}
          {!isEdit && employeeId.trim().length === 0 && (
            <p className="text-xs text-rose-600">Employee ID is required.</p>
          )}

          <label
            htmlFor={`${fieldId}-full-name`}
            className="text-xs font-semibold text-slate-600"
          >
            Full name
          </label>
          <input
            id={`${fieldId}-full-name`}
            type="text"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            autoComplete="off"
            maxLength={MAX_FULL_NAME_LENGTH}
            placeholder="e.g. Ahmed Ali"
            className={`${FIELD_CLASS} mt-0`}
          />
          {trimmedName.length === 0 && (
            <p className="text-xs text-rose-600">Full name is required.</p>
          )}
          {nameTooLong && (
            <p className="text-xs text-rose-600">
              Full name must be at most {MAX_FULL_NAME_LENGTH} characters.
            </p>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`${fieldId}-department`}
                className="text-xs font-semibold text-slate-600"
              >
                Department
              </label>
              <input
                id={`${fieldId}-department`}
                type="text"
                value={department}
                onChange={(event) => setDepartment(event.target.value)}
                autoComplete="off"
                maxLength={MAX_DEPARTMENT_LENGTH}
                placeholder="Optional"
                className={`${FIELD_CLASS} mt-0`}
              />
              {departmentTooLong && (
                <p className="mt-1 text-xs text-rose-600">
                  At most {MAX_DEPARTMENT_LENGTH} characters.
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor={`${fieldId}-job-title`}
                className="text-xs font-semibold text-slate-600"
              >
                Job title
              </label>
              <input
                id={`${fieldId}-job-title`}
                type="text"
                value={jobTitle}
                onChange={(event) => setJobTitle(event.target.value)}
                autoComplete="off"
                maxLength={MAX_JOB_TITLE_LENGTH}
                placeholder="Optional"
                className={`${FIELD_CLASS} mt-0`}
              />
              {jobTitleTooLong && (
                <p className="mt-1 text-xs text-rose-600">
                  At most {MAX_JOB_TITLE_LENGTH} characters.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`${fieldId}-phone`}
                className="text-xs font-semibold text-slate-600"
              >
                Phone
              </label>
              <input
                id={`${fieldId}-phone`}
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                autoComplete="off"
                maxLength={MAX_PHONE_LENGTH}
                placeholder="Optional"
                className={`${FIELD_CLASS} mt-0`}
              />
              {phoneTooLong && (
                <p className="mt-1 text-xs text-rose-600">
                  At most {MAX_PHONE_LENGTH} characters.
                </p>
              )}
            </div>
            <div>
              <label
                htmlFor={`${fieldId}-hire-date`}
                className="text-xs font-semibold text-slate-600"
              >
                Hire date
              </label>
              <input
                id={`${fieldId}-hire-date`}
                type="date"
                value={hireDate}
                onChange={(event) => setHireDate(event.target.value)}
                className={`${FIELD_CLASS} mt-0`}
              />
            </div>
          </div>

          {isEdit && (
            <div>
              <label
                htmlFor={`${fieldId}-status`}
                className="text-xs font-semibold text-slate-600"
              >
                Employment status
              </label>
              <select
                id={`${fieldId}-status`}
                value={isActive ? "active" : "inactive"}
                onChange={(event) =>
                  setIsActive(event.target.value === "active")
                }
                className={`${FIELD_CLASS} mt-0`}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="flex items-start gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-600"
            >
              <TriangleAlert size={14} className="mt-0.5 shrink-0" />
              {error}
            </p>
          )}

          <div className="mt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={isPending}
              className="rounded-xl px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isPending && <LoaderCircle size={14} className="animate-spin" />}
              {isEdit ? "Save changes" : "Create employee"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
