
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/prisma";
import { requireRole } from "@/server/modules/auth/session-user";
import { updateEmployee } from "@/server/modules/employees/employee.service";
import type { UpdateEmployeeInput } from "@/server/modules/employees/employee.types";

type RouteContext = {
  params: Promise<{
    employeeId: string;
  }>;
};

export async function GET(
  request: NextRequest,
  { params }: RouteContext
) {
  try {
    const { employeeId } = await params;
    const id = Number(employeeId);

    // Validate employee ID
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid employee ID",
        },
        { status: 400 }
      );
    }

    // Find employee by ID
    const employee = await prisma.employee.findUnique({
      where: {
        employeeId: id,
      },
    });

    // Employee not found
    if (!employee) {
      return NextResponse.json(
        {
          success: false,
          message: "Employee not found",
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: employee,
    });
  } catch (error) {
    console.error("Get employee failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 }
    );
  }
}

/**
 * `PATCH /api/v1/employees/:employeeId` - update editable employee fields.
 * Restricted to ADMIN and HR roles. The employee ID is taken from the URL
 * path only and can never be changed by the request body.
 * Body: `{ fullName, department?, jobTitle?, phone?, hireDate?, isActive? }`.
 */
export async function PATCH(
  request: NextRequest,
  { params }: RouteContext,
) {
  try {
    const auth = await requireRole(request, ["ADMIN", "HR"]);
    if (!auth.ok) return auth.response;

    const { employeeId } = await params;
    const id = Number(employeeId);

    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json(
        { success: false, message: "Invalid employee ID" },
        { status: 400 },
      );
    }

    const body = (await request.json().catch(() => null)) as
      | {
          fullName?: unknown;
          department?: unknown;
          jobTitle?: unknown;
          phone?: unknown;
          hireDate?: unknown;
          isActive?: unknown;
        }
      | null;

    if (!body || typeof body !== "object" || typeof body.fullName !== "string") {
      return NextResponse.json(
        { success: false, message: "Provide a fullName in the request body." },
        { status: 400 },
      );
    }

    const input: UpdateEmployeeInput = { fullName: body.fullName };

    if (body.department !== undefined) {
      if (typeof body.department !== "string") {
        return invalidField("department");
      }
      input.department = body.department;
    }
    if (body.jobTitle !== undefined) {
      if (typeof body.jobTitle !== "string") {
        return invalidField("jobTitle");
      }
      input.jobTitle = body.jobTitle;
    }
    if (body.phone !== undefined) {
      if (typeof body.phone !== "string") {
        return invalidField("phone");
      }
      input.phone = body.phone;
    }
    if (body.hireDate !== undefined) {
      if (
        body.hireDate !== null &&
        typeof body.hireDate !== "string"
      ) {
        return invalidField("hireDate");
      }
      input.hireDate = body.hireDate as string | null;
    }
    if (body.isActive !== undefined) {
      if (typeof body.isActive !== "boolean") {
        return invalidField("isActive");
      }
      input.isActive = body.isActive;
    }

    const result = await updateEmployee(id, input);

    if (!result.ok) {
      const status = result.error.code === "NOT_FOUND" ? 404 : 400;

      return NextResponse.json(
        { success: false, message: result.error.message },
        { status },
      );
    }

    return NextResponse.json({ success: true, data: result.employee });
  } catch (error) {
    console.error("Employee update API failed:", error);

    return NextResponse.json(
      { success: false, message: "Failed to update the employee." },
      { status: 500 },
    );
  }
}

function invalidField(field: string) {
  return NextResponse.json(
    { success: false, message: `Invalid value for ${field}.` },
    { status: 400 },
  );
}
