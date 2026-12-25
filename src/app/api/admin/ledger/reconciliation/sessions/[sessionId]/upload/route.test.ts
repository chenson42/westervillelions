/** POST .../upload: refusals before any write, confirmAccount, outcomes. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/permissions-server", () => ({ hasFeature: vi.fn() }));
vi.mock("@/lib/reconciliation-writes", () => ({ applyUpload: vi.fn() }));

import { POST } from "./route";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { applyUpload } from "@/lib/reconciliation-writes";

const SESSION = "11111111-1111-4111-8111-111111111111";
const HEADER = "Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #";
const GOOD = `${HEADER}\nCREDIT,03/08/2001,INVENTED DEPOSIT,25.00,ACH_CREDIT,1025.00,`;

function call(content: string | null, fields: Record<string, string> = {}, sessionId = SESSION) {
  const form = new FormData();
  if (content !== null) form.set("file", new File([content], "Chase0000_Activity_20010315.CSV"));
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return POST({ formData: async () => form } as unknown as NextRequest, {
    params: Promise.resolve({ sessionId }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(auth).mockResolvedValue({ user: { id: "user-1" } } as never);
  vi.mocked(hasFeature).mockResolvedValue(true);
  vi.mocked(applyUpload).mockResolvedValue({ outcome: "applied", result: { added: 1 } as never });
});

describe("POST .../upload", () => {
  it("403 and a non-UUID session never reach the write", async () => {
    vi.mocked(hasFeature).mockResolvedValue(false);
    expect((await call(GOOD)).status).toBe(403);
    vi.mocked(hasFeature).mockResolvedValue(true);
    expect((await call(GOOD, {}, "nope")).status).toBe(404);
    expect(applyUpload).not.toHaveBeenCalled();
  });

  it.each([
    ["no file", null, 400],
    ["an empty file", "", 400],
    ["a bad header", "a,b,c\n1,2,3", 400],
    ["a bad row", `${HEADER}\nCREDIT,not-a-date,X,1.00,ACH_CREDIT,1.00,`, 400],
    ["an oversized file", "x".repeat(2 * 1024 * 1024 + 1), 413],
  ])("%s is refused before any write", async (_name, content, status) => {
    expect((await call(content)).status).toBe(status);
    expect(applyUpload).not.toHaveBeenCalled();
  });

  it("passes parsed rows and confirmAccount only for the exact string 'true'", async () => {
    expect((await call(GOOD)).status).toBe(201);
    expect(applyUpload).toHaveBeenLastCalledWith(
      expect.objectContaining({
        sessionId: SESSION,
        pendingCount: 0,
        filename: "Chase0000_Activity_20010315.CSV",
        confirmAccount: false,
        rows: [expect.objectContaining({ postingDate: "2001-03-08", amountCents: 2500 })],
      }),
    );
    await call(GOOD, { confirmAccount: "true" });
    expect(applyUpload).toHaveBeenLastCalledWith(expect.objectContaining({ confirmAccount: true }));
  });

  it("409 wrong account carries the code and reason", async () => {
    vi.mocked(applyUpload).mockResolvedValue({ outcome: "wrong_account", reason: "no_overlap" });
    const res = await call(GOOD);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      code: "wrong_account_suspected",
      reason: "no_overlap",
    });
  });

  it.each([
    ["not_found", 404],
    ["not_open", 409],
    ["try_again", 409],
  ] as const)("%s -> %i", async (outcome, status) => {
    vi.mocked(applyUpload).mockResolvedValue({ outcome });
    expect((await call(GOOD)).status).toBe(status);
  });
});
