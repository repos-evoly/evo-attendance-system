import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Route-level tests for `PATCH /api/v1/employees/[employeeId]`.
 * `requireRole` and the employee service are mocked so the assertions stay
 * focused on authorization wiring, request parsing, and status mapping.
 */
vi.mock("@/server/prisma", () => ({ prisma: {} }));

vi.mock("@/server/modules/auth/session-user", () => ({
  requireRole: vi.fn(),
}));

vi.mock("@/server/modules/employees/employee.service", () => ({
  updateEmployee: vi.fn(),
}));

import { requireRole } from "@/server/modules/auth/session-user";
import { updateEmployee } from "@/server/modules/employees/employee.service";
import { PATCH } from "./route";

const mockRequireRole = vi.mocked(requireRole);
const mockUpdateEmployee = vi.mocked(updateEmployee);

const ROUTE_CONTEXT = { params: Promise.resolve({ employeeId: "18" }) };

function requestWithBody(body: unknown): NextRequest {
  return {
    json: async () => body,
  } as unknown as NextRequest;
}

function authenticated() {
  mockRequireRole.mockResolvedValue({
    ok: true,
    user: {
      userId: BigInt(1),
      username: "admin",
      role: "ADMIN",
      isActive: true,
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("PATCH /api/v1/employees/[employeeId] authorization", () => {
  it("requires ADMIN or HR role", async () => {
    authenticated();
    mockUpdateEmployee.mockResolvedValue({
      ok: true,
      employee: { employeeId: 18 } as never,
    });

    await PATCH(requestWithBody({ fullName: "Sara" }), ROUTE_CONTEXT);

    expect(mockRequireRole).toHaveBeenCalledWith(expect.anything(), [
      "ADMIN",
      "HR",
    ]);
  });

  it("returns the auth response and never calls the service when forbidden", async () => {
    // e.g. MANAGER, VIEWER, or EMPLOYEE role: requireRole answers 403.
    mockRequireRole.mockResolvedValue({
      ok: false,
      response: NextResponse.json(
        { success: false, message: "Forbidden: insufficient permissions." },
        { status: 403 },
      ),
    });

    const response = await PATCH(
      requestWithBody({ fullName: "Sara" }),
      ROUTE_CONTEXT,
    );

    expect(response.status).toBe(403);
    expect(mockUpdateEmployee).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/v1/employees/[employeeId] handling", () => {
  it("updates the employee and returns 200", async () => {
    authenticated();
    mockUpdateEmployee.mockResolvedValue({
      ok: true,
      employee: { employeeId: 18, fullName: "Sara Mohamed" } as never,
    });

    const response = await PATCH(
      requestWithBody({
        fullName: "Sara Mohamed",
        department: "HR",
        isActive: false,
      }),
      ROUTE_CONTEXT,
    );

    expect(response.status).toBe(200);
    expect(mockUpdateEmployee).toHaveBeenCalledWith(18, {
      fullName: "Sara Mohamed",
      department: "HR",
      isActive: false,
    });
  });

  it("takes the employee ID from the path, never from the body", async () => {
    authenticated();
    mockUpdateEmployee.mockResolvedValue({
      ok: true,
      employee: { employeeId: 18 } as never,
    });

    await PATCH(
      requestWithBody({ fullName: "Sara", employeeId: 999, shiftId: 4 }),
      ROUTE_CONTEXT,
    );

    const [id, input] = mockUpdateEmployee.mock.calls[0]!;
    expect(id).toBe(18);
    expect(input).not.toHaveProperty("employeeId");
    expect(input).not.toHaveProperty("shiftId");
  });

  it("returns 404 when the employee does not exist", async () => {
    authenticated();
    mockUpdateEmployee.mockResolvedValue({
      ok: false,
      error: { code: "NOT_FOUND", message: "Employee not found." },
    });

    const response = await PATCH(
      requestWithBody({ fullName: "Sara" }),
      ROUTE_CONTEXT,
    );

    expect(response.status).toBe(404);
  });

  it("returns 400 for invalid input without calling deeper layers wrongly", async () => {
    authenticated();
    mockUpdateEmployee.mockResolvedValue({
      ok: false,
      error: { code: "INVALID_FULL_NAME", message: "Bad name." },
    });

    const response = await PATCH(
      requestWithBody({ fullName: "" }),
      ROUTE_CONTEXT,
    );

    expect(response.status).toBe(400);
  });

  it("returns 400 when fullName is missing from the body", async () => {
    authenticated();

    const response = await PATCH(
      requestWithBody({ department: "HR" }),
      ROUTE_CONTEXT,
    );

    expect(response.status).toBe(400);
    expect(mockUpdateEmployee).not.toHaveBeenCalled();
  });

  it("returns 400 for a non-integer path employee ID", async () => {
    authenticated();

    const response = await PATCH(requestWithBody({ fullName: "Sara" }), {
      params: Promise.resolve({ employeeId: "abc" }),
    });

    expect(response.status).toBe(400);
    expect(mockUpdateEmployee).not.toHaveBeenCalled();
  });
});
