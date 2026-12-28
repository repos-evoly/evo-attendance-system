"use client";

import { useCallback, useState } from "react";
import type {
  ReportColumnKey,
  ReportFormat,
} from "@/types/attendance/report-export.types";

export interface ReportExportRequest {
  from: string;
  to: string;
  /** Omit or leave empty for all employees. */
  employeeIds?: number[];
  columns: ReportColumnKey[];
  format: ReportFormat;
  /** Include Friday/Saturday rows. Defaults to true on the server. */
  includeWeekends?: boolean;
}

export interface UseReportExportResult {
  isPending: boolean;
  error: string | null;
  exportReport: (request: ReportExportRequest) => Promise<boolean>;
}

/**
 * Triggers `GET /api/v1/attendance/report-export` and saves the returned file.
 *
 * The endpoint returns a binary attachment rather than the JSON envelope used
 * by `api-client.ts`, so the response is read as a blob. The session cookie
 * is sent automatically (same-origin request). Returns true when the download
 * started; on failure `error` carries the server's message.
 */
export function useReportExport(): UseReportExportResult {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exportReport = useCallback(
    async (request: ReportExportRequest): Promise<boolean> => {
      setIsPending(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          from: request.from,
          to: request.to,
          columns: request.columns.join(","),
          format: request.format,
        });

        if (request.employeeIds && request.employeeIds.length > 0) {
          params.set("employeeIds", request.employeeIds.join(","));
        }

        params.set(
          "includeWeekends",
          request.includeWeekends === false ? "false" : "true",
        );

        const response = await fetch(
          `/api/v1/attendance/report-export?${params.toString()}`,
          { headers: { Accept: "*/*" } },
        );

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            message?: string;
          } | null;

          throw new Error(
            payload?.message ?? `Export failed with status ${response.status}`,
          );
        }

        const blob = await response.blob();
        const disposition = response.headers.get("Content-Disposition") ?? "";
        const match = /filename="?([^";]+)"?/.exec(disposition);
        const filename =
          match?.[1] ?? `attendance-report.${request.format}`;

        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);

        return true;
      } catch (caught) {
        setError(
          caught instanceof Error && caught.message
            ? caught.message
            : "Failed to export the report",
        );
        return false;
      } finally {
        setIsPending(false);
      }
    },
    [],
  );

  return { isPending, error, exportReport };
}

