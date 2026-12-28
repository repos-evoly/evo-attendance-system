"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  FileText,
  LoaderCircle,
  Search,
  TriangleExclamationPoint,
  X,
} from "lucide-react";
import {
  REPORT_COLUMN_GROUPS,
  REPORT_MAX_RANGE_DAYS,
  type ReportColumnKey,
  type ReportFormat,
} from "@/types/attendance/report-export.types";
import { useEmployees } from "@/hooks/attendance/useEmployees";
import { useReportExport } from "@/hooks/attendance/useReportExport";
import { matchesName } from "@/lib/attendance/attendance.utils";
import { DATE_INPUT_CLASS } from "./ReportFilters";

interface ExportReportDialogProps {
  open: boolean;
  onClose: () => void;
  /** Initial range (the month currently selected on the page). */
  defaultFrom: string;
  defaultTo: string;
}

type EmployeeScope = "all" | "selected";

const ALL_COLUMNS = new Set<ReportColumnKey>(
  REPORT_COLUMN_GROUPS.flatMap((group) =>
    group.columns.map((column) => column.key),
  ),
);

const MAX_VISIBLE_EMPLOYEES = 200;

function daysBetween(from: string, to: string): number {
  const fromMs = Date.parse(`${from}T00:00:00.000Z`);
  const toMs = Date.parse(`${to}T00:00:00.000Z`);

  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return Number.NaN;

  return Math.round((toMs - fromMs) / 86_400_000) + 1;
}

/**
 * Configuration dialog for the flexible attendance report export.
 *
 * Collects a custom date range, an employee selection (all or a searchable
 * multi-pick), the report columns and the output format, then downloads the
 * generated file through `useReportExport`. The body mounts only while open,
 * so every open starts from the page's current month.
 */
export function ExportReportDialog({
  open,
  onClose,
  defaultFrom,
  defaultTo,
}: ExportReportDialogProps) {
  if (!open) return null;

  return (
    <ExportReportDialogBody
      onClose={onClose}
      defaultFrom={defaultFrom}
      defaultTo={defaultTo}
    />
  );
}

function ExportReportDialogBody({
  onClose,
  defaultFrom,
  defaultTo,
}: Omit<ExportReportDialogProps, "open">) {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [scope, setScope] = useState<EmployeeScope>("all");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [employeeQuery, setEmployeeQuery] = useState("");
  const [columns, setColumns] = useState<Set<ReportColumnKey>>(
    () => new Set(ALL_COLUMNS),
  );
  const [format, setFormat] = useState<ReportFormat>("xlsx");
  const [includeWeekends, setIncludeWeekends] = useState(true);

  const { employees, isLoading: isEmployeesLoading, error: employeesError } =
    useEmployees();
  const { isPending, error, exportReport } = useReportExport();

  // Escape closes the dialog, matching the existing dialogs.
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKey);

    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  const activeEmployees = useMemo(
    () => employees.filter((employee) => employee.isActive),
    [employees],
  );

  const filteredEmployees = useMemo(() => {
    const query = employeeQuery.trim();

    return activeEmployees.filter(
      (employee) =>
        matchesName(employee.fullName, query) ||
        (query.length > 0 && String(employee.employeeId).includes(query)),
    );
  }, [activeEmployees, employeeQuery]);

  const rangeDays = daysBetween(from, to);
  const rangeValid =
    from !== "" &&
    to !== "" &&
    !Number.isNaN(rangeDays) &&
    rangeDays >= 1 &&
    rangeDays <= REPORT_MAX_RANGE_DAYS;

  const canSubmit =
    !isPending &&
    rangeValid &&
    columns.size > 0 &&
    (scope === "all" || selectedIds.size > 0) &&
    !isEmployeesLoading;

  const toggleColumn = (key: ReportColumnKey) => {
    setColumns((current) => {
      const next = new Set(current);

      if (next.has(key)) next.delete(key);
      else next.add(key);

      return next;
    });
  };

  const toggleEmployee = (employeeId: number) => {
    setSelectedIds((current) => {
      const next = new Set(current);

      if (next.has(employeeId)) next.delete(employeeId);
      else next.add(employeeId);

      return next;
    });
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;

    const ok = await exportReport({
      from,
      to,
      employeeIds:
        scope === "selected" ? [...selectedIds] : undefined,
      columns: [...columns],
      format,
      includeWeekends,
    });

    if (ok) onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export attendance report"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="glass-card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/70 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">
              Export Attendance Report
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Choose a date range, employees, columns and format.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Date range */}
          <fieldset>
            <legend className="text-xs font-semibold text-slate-600">
              Date Range
            </legend>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <span className="sr-only">Start date</span>
                <input
                  type="date"
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                  aria-label="Start date"
                  className={DATE_INPUT_CLASS}
                />
              </label>
              <span className="text-sm text-slate-400">to</span>
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <span className="sr-only">End date</span>
                <input
                  type="date"
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                  aria-label="End date"
                  className={DATE_INPUT_CLASS}
                />
              </label>
            </div>
            {!rangeValid && (from !== "" || to !== "") && (
              <p className="mt-1.5 text-xs text-rose-600">
                {from > to
                  ? "The start date must not be after the end date."
                  : `The range must be between 1 and ${REPORT_MAX_RANGE_DAYS} days.`}
              </p>
            )}
          </fieldset>

          {/* Employee selection */}
          <fieldset>
            <legend className="text-xs font-semibold text-slate-600">
              Employees
            </legend>
            <div className="mt-2 flex gap-4 text-sm text-slate-600">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="employee-scope"
                  checked={scope === "all"}
                  onChange={() => setScope("all")}
                />
                All employees
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="employee-scope"
                  checked={scope === "selected"}
                  onChange={() => setScope("selected")}
                />
                Select employees
              </label>
            </div>

            {scope === "selected" && (
              <div className="mt-2 rounded-2xl border border-slate-200 bg-white/60 p-3">
                <div className="relative">
                  <Search
                    size={15}
                    aria-hidden
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="search"
                    value={employeeQuery}
                    onChange={(event) => setEmployeeQuery(event.target.value)}
                    placeholder="Search by name or employee ID…"
                    aria-label="Search employees"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-700 outline-none transition placeholder:text-slate-400 focus:ring-2 focus:ring-violet-300"
                  />
                </div>

                <p className="mt-2 text-xs text-slate-500">
                  {selectedIds.size} selected
                  {filteredEmployees.length > MAX_VISIBLE_EMPLOYEES &&
                    ` · showing first ${MAX_VISIBLE_EMPLOYEES} matches`}
                </p>

                <ul className="mt-1 max-h-44 space-y-0.5 overflow-y-auto">
                  {filteredEmployees
                    .slice(0, MAX_VISIBLE_EMPLOYEES)
                    .map((employee) => (
                      <li key={employee.employeeId}>
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 transition-colors hover:bg-violet-50">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(employee.employeeId)}
                            onChange={() => toggleEmployee(employee.employeeId)}
                          />
                          <span className="truncate">{employee.fullName}</span>
                          <span className="ml-auto text-xs text-slate-400">
                            #{employee.employeeId}
                          </span>
                        </label>
                      </li>
                    ))}
                  {!isEmployeesLoading && filteredEmployees.length === 0 && (
                    <li className="px-2 py-3 text-sm text-slate-400">
                      No matching employees.
                    </li>
                  )}
                </ul>
              </div>
            )}
          </fieldset>

          {/* Weekend inclusion */}
          <fieldset>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={includeWeekends}
                onChange={(event) => setIncludeWeekends(event.target.checked)}
              />
              Include Weekends (Friday and Saturday)
            </label>
          </fieldset>

          {/* Columns */}
          <fieldset>
            <legend className="text-xs font-semibold text-slate-600">
              Columns
            </legend>
            <div className="mt-2 flex gap-3 text-xs">
              <button
                type="button"
                onClick={() => setColumns(new Set(ALL_COLUMNS))}
                className="font-medium text-violet-600 hover:text-violet-700"
              >
                Select all
              </button>
              <span className="text-slate-300">·</span>
              <button
                type="button"
                onClick={() => setColumns(new Set())}
                className="font-medium text-slate-500 hover:text-slate-700"
              >
                Clear all
              </button>
            </div>
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {REPORT_COLUMN_GROUPS.map((group) => (
                <div
                  key={group.label}
                  className="rounded-2xl border border-slate-200 bg-white/60 p-3"
                >
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {group.label}
                  </p>
                  <ul className="space-y-1">
                    {group.columns.map((column) => (
                      <li key={column.key}>
                        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                          <input
                            type="checkbox"
                            checked={columns.has(column.key)}
                            onChange={() => toggleColumn(column.key)}
                          />
                          {column.label}
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            {columns.size === 0 && (
              <p className="mt-1.5 text-xs text-rose-600">
                Select at least one column.
              </p>
            )}
          </fieldset>

          {/* Format */}
          <fieldset>
            <legend className="text-xs font-semibold text-slate-600">
              Format
            </legend>
            <div className="mt-2 flex gap-4 text-sm text-slate-600">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="export-format"
                  checked={format === "xlsx"}
                  onChange={() => setFormat("xlsx")}
                />
                <FileSpreadsheet size={15} className="text-emerald-600" />
                Excel (.xlsx)
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="export-format"
                  checked={format === "pdf"}
                  onChange={() => setFormat("pdf")}
                />
                <FileText size={15} className="text-rose-600" />
                PDF (.pdf)
              </label>
            </div>
          </fieldset>

          {(error ?? employeesError) && (
            <p
              role="alert"
              className="flex items-start gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-600"
            >
              <TriangleExclamationPoint size={14} className="mt-0.5 shrink-0" />
              {error ?? employeesError}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200/70 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded-xl px-3 py-2 text-sm font-medium text-slate-500 transition-colors hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? (
              <LoaderCircle size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
            Export
          </button>
        </div>
      </div>
    </div>
  );
}
