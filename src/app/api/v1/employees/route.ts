
import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/server/modules/auth/session-user";
import { createEmployee, getEmployees } from "@/server/modules/employees/employee.service";

export async function GET() {
  try {
    const employees = await getEmployees();

    return NextResponse.json({
      success: true,
      data: employees,
    });
  } catch (error) {
    console.error("Failed to fetch employees:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch employees",
      },
      { status: 500 },
    );
  }
}

/**
 * `POST /api/v1/employees` - create an employee.
 * Restricted to ADMIN and HR roles.
 * Body: `{ employeeId, fullName, department?, jobTitle?, phone?, hireDate? }`.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole(request, ["ADMIN", "HR"]);
    if (!auth.ok) return auth.response;

    const body = (await request.json().catch(() => null)) as
      | {
          employeeId?: unknown;
          fullName?: unknown;
          department?: unknown;
          jobTitle?: unknown;
          phone?: unknown;
          hireDate?: unknown;
        }
      | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { success: false, message: "Provide a JSON request body." },
        { status: 400 },
      );
    }

    if (typeof body.employeeId !== "number" || typeof body.fullName !== "string") {
      return NextResponse.json(
        {
          success: false,
          message: "Provide a numeric employeeId and a fullName.",
        },
        { status: 400 },
      );
    }

    const optionalString = (value: unknown): string | undefined =>
      typeof value === "string" ? value : undefined;

    const result = await createEmployee({
      employeeId: body.employeeId,
      fullName: body.fullName,
      department: optionalString(body.department),
      jobTitle: optionalString(body.jobTitle),
      phone: optionalString(body.phone),
      hireDate:
        body.hireDate === null || body.hireDate === undefined
          ? null
          : optionalString(body.hireDate),
    });

    if (!result.ok) {
      const status =
        result.error.code === "DUPLICATE_EMPLOYEE_ID" ? 409 : 400;

      return NextResponse.json(
        { success: false, message: result.error.message },
        { status },
      );
    }

    return NextResponse.json({ success: true, data: result.employee }, { status: 201 });
  } catch (error) {
    console.error("Employee create API failed:", error);

    return NextResponse.json(
      { success: false, message: "Failed to create the employee." },
      { status: 500 },
    );
  }
}
