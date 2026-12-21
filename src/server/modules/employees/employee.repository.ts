
import { prisma } from "@/server/prisma";

export async function findAllEmployees() {
  return prisma.employee.findMany({
    orderBy: {
      employeeId: "asc",
    },
  });
}

export async function createEmployee(input: {
  employeeId: number;
  fullName: string;
  department: string | null;
  jobTitle: string | null;
  phone: string | null;
  hireDate: Date | null;
}) {
  return prisma.employee.create({
    data: {
      employeeId: input.employeeId,
      fullName: input.fullName,
      department: input.department,
      jobTitle: input.jobTitle,
      phone: input.phone,
      hireDate: input.hireDate,
    },
  });
}

/**
 * Updates the editable columns of one employee. `employeeId` is the lookup
 * key only and is never part of the update data, so it cannot be changed.
 */
export async function updateEmployeeRecord(
  employeeId: number,
  data: {
    fullName?: string;
    department?: string | null;
    jobTitle?: string | null;
    phone?: string | null;
    hireDate?: Date | null;
    isActive?: boolean;
  },
) {
  return prisma.employee.update({
    where: { employeeId },
    data: {
      ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
      ...(data.department !== undefined ? { department: data.department } : {}),
      ...(data.jobTitle !== undefined ? { jobTitle: data.jobTitle } : {}),
      ...(data.phone !== undefined ? { phone: data.phone } : {}),
      ...(data.hireDate !== undefined ? { hireDate: data.hireDate } : {}),
      ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
    },
  });
}
