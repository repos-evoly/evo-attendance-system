import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Route-level tests for `GET /api/v1/attendance/report-export`.
 * Auth, the export service and both generators are mocked so the assertions
 * stay focused on authorization wiring, parameter validation and the binary
 * response contract.
 */
vi.mock("@/server/prisma", () => ({ prisma: {} }));

vi.mock("@/server/modules/auth/session-user", () => ({
  requireRole: vi.fn(),
}));

vi.mock("@/server/modules/attendance/report-export.service", () => ({
  parseReportExportParams: vi.fn(),
  buildReportExport: vi.fn(),
}));

vi.mock("@/server/modules/attendance/report-export.xlsx", () => ({
  generateReportXlsx: vi.fn(),
}));

vi.mock("@/server/modules/attendance/report-export.pdf", () => ({
  generateReportPdf: vi.fn(),
}));

import { requireRole } from "@/server/modules/auth/session-user";
import {
  buildReportExport,
  parseReportExportParams,
} from "@/server/modules/attendance/report-export.service";
import { generateReportXlsx } from "@/server/modules/attendance/report-export.xlsx";
import { generateReportPdf } from "@/server/modules/attendance/report-export.pdf";
import { GET } from "./route";
import type { ReportColumnKey } from "@/types/attendance/report-export.types";

const mockRequireRole = vi.mocked(requireRole);
const mockParse = vi.mocked(parseReportExportParams);
const mockBuild = vi.mocked(buildReportExport);
const mockXlsx = vi.mocked(generateReportXlsx);
const mockPdf = vi.mocked(generateReportPdf);

function requestWithQuery(query: string): NextRequest {
  return {
    nextUrl: { searchParams: new URLSearchParams(query) },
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

const VALID_COLUMNS: ReportColumnKey[] = [
  "employeeId",
  "fullName",
  "date",
  "status",
];

const VALID_PARAMS = {
  from: "2020-01-01",
  to: "2020-01-31",
  columns: VALID_COLUMNS,
  format: "xlsx" as const,
};

const RESULT = {
  meta: { ...VALID_PARAMS, employeeCount: 1, rowCount: 31, generatedAt: "" },
  rows: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  authenticated();
  mockParse.mockReturnValue({ ok: true, params: { ...VALID_PARAMS } });
  mockBuild.mockResolvedValue(RESULT as never);
  mockXlsx.mockResolvedValue({
    filename: "report.xlsx",
    contentType: "application/vnd.test",
    body: Buffer.from("xlsx"),
  });
  mockPdf.mockResolvedValue({
    filename: "report.pdf",
    contentType: "application/pdf",
    body: Buffer.from("%PDF-1.4"),
  });
});

describe("GET /api/v1/attendance/report-export authorization", () => {
  it("requires ADMIN, HR or MANAGER", async () => {
    await GET(requestWithQuery("from=2020-01-01&to=2020-01-02"));

    expect(mockRequireRole).toHaveBeenCalledWith(expect.anything(), [
      "ADMIN",
      "HR",
      "MANAGER",
    ]);
  });

  it("returns the auth response without generating a file when forbidden", async () => {
    mockRequireRole.mockResolvedValue({
      ok: false,
      response: NextResponse.json(
        { success: false, message: "Forbidden: insufficient permissions." },
        { status: 403 },
      ),
    });

    const response = await GET(requestWithQuery("from=2020-01-01&to=2020-01-02"));

    expect(response.status).toBe(403);
    expect(mockParse).not.toHaveBeenCalled();
    expect(mockBuild).not.toHaveBeenCalled();
  });
});

describe("GET /api/v1/attendance/report-export handling", () => {
  it("returns 400 with the validation message for bad params", async () => {
    mockParse.mockReturnValue({ ok: false, message: "bad range" });

    const response = await GET(requestWithQuery("from=x&to=y"));
    const payload = await response.json();

    expect(response.status).toBe(400);
    expect(payload.message).toBe("bad range");
    expect(mockBuild).not.toHaveBeenCalled();
  });

  it("returns the xlsx file with download headers", async () => {
    const response = await GET(
      requestWithQuery("from=2020-01-01&to=2020-01-31&format=xlsx"),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/vnd.test");
    expect(response.headers.get("Content-Disposition")).toContain(
      'filename="report.xlsx"',
    );
    expect(mockXlsx).toHaveBeenCalled();
    expect(mockPdf).not.toHaveBeenCalled();
  });

  it("returns the pdf file for format=pdf", async () => {
    mockParse.mockReturnValue({
      ok: true,
      params: { ...VALID_PARAMS, format: "pdf" },
    });

    const response = await GET(
      requestWithQuery("from=2020-01-01&to=2020-01-31&format=pdf"),
    );

    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(mockPdf).toHaveBeenCalled();
    expect(mockXlsx).not.toHaveBeenCalled();
  });

  it("returns 500 when generation fails", async () => {
    mockBuild.mockRejectedValue(new Error("db down"));

    const response = await GET(
      requestWithQuery("from=2020-01-01&to=2020-01-31&format=xlsx"),
    );
    const payload = await response.json();

    expect(response.status).toBe(500);
    expect(payload.success).toBe(false);
  });
});
