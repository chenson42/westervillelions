/**
 * POST /api/admin/ledger/reconciliation/sessions/[sessionId]/upload
 *
 * multipart/form-data: `file` (a Chase activity-export CSV), optional
 * `confirmAccount="true"`. Parsed in memory and discarded; only the derived
 * bank rows are persisted (parse-and-discard: no raw-file retention).
 *
 * An open session takes any number of uploads (DECISION-135). Each adds only
 * new rows and sets or clears "not in the latest download"; nothing is deleted.
 * Pending rows are counted, not stored.
 *
 * Gate: LEDGER_RECORD
 *
 * Response 201: UploadResponse
 * Errors:
 *   400 — invalid multipart body, empty/non-UTF-8 file, bad header, or a
 *         row-level parse failure (names the row number + bad value)
 *   404 — session not found (or non-UUID id)
 *   409 — `wrong_account_suspected` (WrongAccountBody; re-post with
 *         confirmAccount), `session_not_open`, `try_again`
 *   413 — file exceeds the 2 MB cap
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { isUuid } from "@/lib/utils";
import type { WrongAccountBody } from "@/lib/reconciliation";
import { parseChaseCsv } from "@/lib/reconciliation-upload";
import { applyUpload } from "@/lib/reconciliation-writes";
import { sessionRefusal } from "../../route-shared";

const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

function badFile(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  try {
    const authSession = await auth();
    if (!authSession?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!(await hasFeature(authSession.user.id, FEATURES.LEDGER_RECORD))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { sessionId } = await params;
    if (!isUuid(sessionId)) return sessionRefusal("not_found");

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return badFile("Invalid multipart form data");
    }

    const file = formData.get("file");
    if (!file || !(file instanceof File)) return badFile("file field is required");
    if (file.size > MAX_FILE_SIZE_BYTES) return badFile("File is too large (max 2MB)", 413);

    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    } catch {
      return badFile("File is empty or not a valid text file");
    }

    // Parse before any transaction: a bad file writes nothing.
    const parsed = parseChaseCsv(text);
    if (!parsed.ok) return badFile(parsed.error);

    const result = await applyUpload({
      sessionId,
      rows: parsed.rows,
      pendingCount: parsed.pendingCount,
      // Display and account check only; the raw file is never persisted.
      filename: file.name || "statement.csv",
      confirmAccount: formData.get("confirmAccount") === "true",
    });

    switch (result.outcome) {
      case "applied":
        return NextResponse.json(result.result, { status: 201 });
      case "wrong_account":
        return NextResponse.json(
          {
            error: "This file looks like a different account. Nothing was loaded.",
            code: "wrong_account_suspected",
            reason: result.reason,
          } satisfies WrongAccountBody,
          { status: 409 },
        );
      case "not_found":
      case "not_open":
      case "try_again":
        return sessionRefusal(result.outcome);
      default: {
        const _exhaustive: never = result;
        return _exhaustive;
      }
    }
  } catch (error) {
    console.error("Error uploading reconciliation CSV:", error);
    return NextResponse.json({ error: "Failed to upload statement" }, { status: 500 });
  }
}
