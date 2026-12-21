"use client";

import { useMemo, useState } from "react";
import { CircleCheck, UserPlus, Users, X } from "lucide-react";
import { DashboardHeader } from "@/components/attendance/layout/DashboardHeader";
import { EmployeesTable } from "@/components/attendance/employees/EmployeesTable";
import { EmployeeFormDialog } from "@/components/attendance/employees/EmployeeFormDialog";
import {
  useCreateEmployee,
  useEmployees,
  useShifts,
  useUpdateEmployee,
} from "@/hooks/attendance/useEmployees";
import { useCurrentUser } from "@/hooks/attendance/useCurrentUser";
import { buildShiftLookup } from "@/lib/attendance/employee.utils";
import type { Employee } from "@/types/attendance/employee.types";
import type { EmployeeFormSubmit } from "@/components/attendance/employees/EmployeeFormDialog";

export default function EmployeesPage() {
  const { employees, isLoading, error, refetch } = useEmployees();
  const { shifts } = useShifts();
  const { currentUser } = useCurrentUser();
  const { createEmployee, isPending, error: createError } = useCreateEmployee();
  const {
    updateEmployee,
    isPending: isUpdating,
    error: updateError,
  } = useUpdateEmployee();

  const [isFormOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const shiftLookup = useMemo(() => buildShiftLookup(shifts), [shifts]);

  const canManage =
    currentUser?.role === "ADMIN" || currentUser?.role === "HR";

  const isEditing = editingEmployee !== null;

  function closeForm() {
    setFormOpen(false);
    setEditingEmployee(null);
  }

  function handleFormSubmit(values: EmployeeFormSubmit) {
    if (isEditing && editingEmployee) {
      updateEmployee(
        editingEmployee.employeeId,
        {
          fullName: values.fullName,
          department: values.department,
          jobTitle: values.jobTitle,
          phone: values.phone,
          hireDate: values.hireDate,
          isActive: values.isActive,
        },
        () => {
          closeForm();
          setSuccessMessage(
            `Employee "${values.fullName}" updated successfully.`,
          );
          refetch();
        },
      );
      return;
    }

    createEmployee(
      {
        employeeId: values.employeeId,
        fullName: values.fullName,
        department: values.department || undefined,
        jobTitle: values.jobTitle || undefined,
        phone: values.phone || undefined,
        hireDate: values.hireDate || undefined,
      },
      () => {
        closeForm();
        setSuccessMessage(`Employee "${values.fullName}" created successfully.`);
        refetch();
      },
    );
  }

  return (
    <>
      <DashboardHeader
        title="Employees"
        description="Browse the employee directory and open a profile for full details."
        actions={
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-2xl bg-violet-50 px-4 py-2.5 text-violet-700 ring-1 ring-inset ring-violet-100">
              <Users size={18} />
              <span className="text-sm font-semibold">
                {isLoading || error ? "—" : employees.length}
              </span>
              <span className="text-xs font-medium text-violet-500">
                employees
              </span>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setSuccessMessage(null);
                  setEditingEmployee(null);
                  setFormOpen(true);
                }}
                className="inline-flex items-center gap-2 rounded-2xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-violet-700 active:scale-[0.98]"
              >
                <UserPlus size={18} />
                Add employee
              </button>
            )}
          </div>
        }
      />

      {successMessage && (
        <div
          role="status"
          className="glass-card flex items-center justify-between gap-3 rounded-2xl border-l-4 border-l-emerald-400 px-4 py-3"
        >
          <div className="flex items-center gap-2 text-emerald-700">
            <CircleCheck size={18} />
            <p className="text-sm font-medium">{successMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            aria-label="Dismiss"
            className="rounded-lg p-1 text-slate-400 transition-colors hover:text-slate-700"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <EmployeesTable
        employees={employees}
        shiftLookup={shiftLookup}
        isLoading={isLoading}
        error={error}
        onRetry={refetch}
        onEdit={
          canManage
            ? (employee) => {
                setSuccessMessage(null);
                setFormOpen(false);
                setEditingEmployee(employee);
              }
            : undefined
        }
      />

      <EmployeeFormDialog
        open={isFormOpen || isEditing}
        employee={editingEmployee}
        isPending={isEditing ? isUpdating : isPending}
        error={isEditing ? updateError : createError}
        onCancel={closeForm}
        onSubmit={handleFormSubmit}
      />
    </>
  );
}
