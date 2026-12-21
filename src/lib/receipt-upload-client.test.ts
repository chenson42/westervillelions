import { describe, it, expect, vi, afterEach } from "vitest";
import {
  isImageFile,
  isHeicFile,
  prepareReceiptFile,
  uploadReceipt,
  ReceiptPrepareError,
  isAbortError,
  RECEIPT_TOO_LARGE_MESSAGE,
  RECEIPT_NETWORK_MESSAGE,
  RECEIPT_UPLOAD_FAILED_MESSAGE,
} from "./receipt-upload-client";

function file(name: string, type: string): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type });
}

describe("isImageFile and isHeicFile", () => {
  it("classify by MIME type and by extension (HEIC with an empty MIME type)", () => {
    expect(isImageFile(file("a.pdf", "application/pdf"))).toBe(false);
    expect(isImageFile(file("a.jpg", "image/jpeg"))).toBe(true);
    expect(isImageFile(file("a.PNG", ""))).toBe(true);
    expect(isHeicFile(file("a.heic", ""))).toBe(true);
    expect(isHeicFile(file("a", "image/heif"))).toBe(true);
    expect(isHeicFile(file("a.jpg", "image/jpeg"))).toBe(false);
  });
});

describe("prepareReceiptFile", () => {
  it("passes a PDF through untouched", async () => {
    const resize = vi.fn();
    const pdf = file("scan.pdf", "application/pdf");
    const out = await prepareReceiptFile(pdf, { resize, decodeHeic: vi.fn() });
    expect(out.blob).toBe(pdf);
    expect(out.displayName).toBe("scan.pdf");
    expect(resize).not.toHaveBeenCalled();
  });

  it("resizes an image and uses the renamed .jpg", async () => {
    const blob = new Blob(["x"]);
    const resize = vi.fn().mockResolvedValue({ blob, name: "lunch.jpg" });
    const out = await prepareReceiptFile(file("lunch.png", "image/png"), {
      resize,
      decodeHeic: vi.fn(),
    });
    expect(out).toEqual({ blob, displayName: "lunch.jpg" });
  });

  it("falls back to the original file when a non-HEIC decode fails", async () => {
    const original = file("odd.jpg", "image/jpeg");
    const out = await prepareReceiptFile(original, {
      resize: vi.fn().mockRejectedValue(new Error("decode")),
      decodeHeic: vi.fn(),
    });
    expect(out.blob).toBe(original);
    expect(out.displayName).toBe("odd.jpg");
  });

  it("retries a HEIC native failure through the WASM decoder and resizes the result", async () => {
    const jpeg = new Blob(["jpeg"]);
    const final = new Blob(["final"]);
    const resize = vi
      .fn()
      .mockRejectedValueOnce(new Error("native"))
      .mockResolvedValueOnce({ blob: final, name: "photo.jpg" });
    const decodeHeic = vi.fn().mockResolvedValue(jpeg);
    const out = await prepareReceiptFile(file("photo.heic", "image/heic"), { resize, decodeHeic });
    expect(decodeHeic).toHaveBeenCalledTimes(1);
    expect(out).toEqual({ blob: final, displayName: "photo.jpg" });
  });

  it("throws ReceiptPrepareError for a HEIC that both decoders fail, never raw bytes", async () => {
    await expect(
      prepareReceiptFile(file("photo.heic", "image/heic"), {
        resize: vi.fn().mockRejectedValue(new Error("native")),
        decodeHeic: vi.fn().mockRejectedValue(new Error("wasm")),
      }),
    ).rejects.toBeInstanceOf(ReceiptPrepareError);
  });
});

describe("uploadReceipt", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubFetch(res: Response | Error) {
    const fn = vi.fn(async (..._args: unknown[]) => {
      if (res instanceof Error) throw res;
      return res;
    });
    vi.stubGlobal("fetch", fn);
    return fn;
  }

  it("returns the key on success and posts to the given URL", async () => {
    const fn = stubFetch(new Response(JSON.stringify({ key: "receipts/x/a.jpg" }), { status: 200 }));
    const out = await uploadReceipt("/api/members/reimbursements/upload", new Blob(["a"]), "a.jpg");
    expect(out).toEqual({ key: "receipts/x/a.jpg" });
    expect(fn.mock.calls[0][0]).toBe("/api/members/reimbursements/upload");
  });

  it("maps a non-JSON 413 to the plain too-large sentence", async () => {
    stubFetch(new Response("Request Entity Too Large", { status: 413 }));
    await expect(uploadReceipt("/u", new Blob(["a"]), "a.pdf")).rejects.toThrow(
      RECEIPT_TOO_LARGE_MESSAGE,
    );
  });

  it("uses the server's text for a JSON error", async () => {
    stubFetch(new Response(JSON.stringify({ error: "File type not allowed." }), { status: 400 }));
    await expect(uploadReceipt("/u", new Blob(["a"]), "a")).rejects.toThrow("File type not allowed.");
  });

  it("uses the generic text for any other failure", async () => {
    stubFetch(new Response("boom", { status: 500 }));
    await expect(uploadReceipt("/u", new Blob(["a"]), "a")).rejects.toThrow(
      RECEIPT_UPLOAD_FAILED_MESSAGE,
    );
  });

  it("maps a network error to the connection text", async () => {
    stubFetch(new TypeError("Failed to fetch"));
    await expect(uploadReceipt("/u", new Blob(["a"]), "a")).rejects.toThrow(RECEIPT_NETWORK_MESSAGE);
  });

  it("rethrows an abort as a distinguishable AbortError", async () => {
    const abort = new DOMException("aborted", "AbortError");
    stubFetch(abort as unknown as Error);
    const err = await uploadReceipt("/u", new Blob(["a"]), "a", new AbortController().signal).catch(
      (e) => e,
    );
    expect(isAbortError(err)).toBe(true);
  });
});
