import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/server/modules/auth/session-user";
import {
  buildReportExport,
  parseReportExportParams,
} from "@/server/modules/attendance/report-export.service";
import { generateReportXlsx } from "@/server/modules/attendance/report-export.xlsx";
import { generateReportPdf } from "@/server/modules/attendance/report-export.pdf";

/**
 * `GET /api/v1/attendance/report-export` - flexible attendance report export.
 *
 * Query parameters:
 *   from=YYYY-MM-DD&to=YYYY-MM-DD          inclusive range (max 366 days)
 *   employeeIds=1,2,3                     optional; omit for all active employees
 *   columns=employeeId,fullName,...       required; see REPORT_COLUMN_KEYS
 *   format=xlsx|pdf                       required
 *
 * Read-only: the endpoint only reads punches/employees/leaves/holidays/waiver
 * flags and returns a generated file. Restricted to ADMIN, HR and MANAGER.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(request, ["ADMIN", "HR", "MANAGER"]);

    if (!auth.ok) {
      return auth.response;
    }

    const parsed = parseReportExportParams(request.nextUrl.searchParams);

    if (!parsed.ok) {
      return NextResponse.json(
        { success: false, message: parsed.message },
        { status: 400 },
      );
    }

    const result = await buildReportExport(parsed.params);
    const file =
      parsed.params.format === "xlsx"
        ? await generateReportXlsx(result, parsed.params.columns)
        : await generateReportPdf(result, parsed.params.columns);

    return new NextResponse(new Uint8Array(file.body), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="${file.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Attendance report export failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to generate the attendance report.",
      },
      { status: 500 },
    );
  }
}
