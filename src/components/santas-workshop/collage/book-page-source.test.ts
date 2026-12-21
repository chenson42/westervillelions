/** The storybook is a second page over the same approved collage view (R7, T5). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { bookAvailable, bookPages } from "@/lib/santas-workshop/book-model";
import type { CollageView } from "@/lib/santas-workshop/collage-contract";

const SRC = join(__dirname, "..", "..", "..");
const BOOK = join(SRC, "app", "santas-workshop", "c", "[token]", "book", "page.tsx");
const COLLAGE = join(SRC, "app", "santas-workshop", "c", "[token]", "page.tsx");
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const view = vi.hoisted(() => ({ current: null as CollageView | null }));
vi.mock("@/lib/santas-workshop/collage-queries", () => ({ getCollage: async () => view.current }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));

const T = (c: string, kind: "group" | "portrait" = "group") => ({ id: `${c}${c}${c}${c}${c}${c}${c}${c}-1111-4111-8111-111111111111`, kind });
const TOKEN = "A".repeat(22);
async function render(): Promise<string> {
  const { default: Page } = await import("../../../app/santas-workshop/c/[token]/book/page");
  return renderToStaticMarkup(await Page({ params: Promise.resolve({ token: TOKEN }) }));
}
const base = { practice: false, arrivesOn: null, tiles: [] };

describe("book page source", () => {
  const code = strip(readFileSync(BOOK, "utf8"));
  it("imports only the collage view and UI/copy modules", () => {
    expect(code).not.toMatch(/@\/lib\/db|photo-access|photo-store|auth\(|searchParams/);
    expect(code).toContain('from "@/lib/santas-workshop/collage-queries"');
    expect(code).not.toMatch(/view\.tiles|check_in|\.name\b|stuffyName|dangerouslySetInnerHTML|console\.|window\.(alert|confirm|prompt)/);
    expect(code).not.toMatch(/"portrait"\s*[,)]\s*\}?|kind="portrait"/);
  });
  it("is noindex, no-referrer, dynamic, and 404s an unknown token", () => {
    const raw = readFileSync(BOOK, "utf8");
    expect(raw).toContain('export const dynamic = "force-dynamic"');
    expect(raw).toMatch(/robots: \{ index: false, follow: false/);
    expect(raw).toContain('referrer: "no-referrer"');
    expect(raw).toMatch(/if \(!view\) notFound\(\)/);
    expect(raw).toContain("bookAvailable(view)");
    expect(raw).toContain("redirect(");
  });
  it("is not in the sitemap or robots, and the global @page rule is untouched", () => {
    for (const f of ["app/sitemap.ts", "app/robots.ts"]) expect(readFileSync(join(SRC, f), "utf8")).not.toMatch(/book|santas-workshop\/c/);
    expect(readFileSync(join(SRC, "app", "santas-workshop", "santas-workshop.css"), "utf8")).toMatch(/@page\s*\{\s*margin: 12mm;\s*\}/);
  });
  it("uses the full variant, ordinal alt text and a print-hidden control", () => {
    expect(code).toContain('collagePhotoPath(id, "full")');
    expect(code).toContain("publicTileAlt");
    expect(readFileSync(join(__dirname, "book-print-button.tsx"), "utf8")).toContain("sw-noprint");
  });
  it("the collage links to the book only inside the live branch with scenes", () => {
    const c = readFileSync(COLLAGE, "utf8");
    const live = c.indexOf('view.state === "live"');
    const at = c.indexOf("/book`");
    expect(live).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(live);
    expect(c.slice(live, at)).toContain("view.scenes.length > 0");
  });
});

describe("book page model", () => {
  it("is available only when live with a scene", () => {
    expect(bookAvailable({ state: "live", scenes: [{ title: "a", caption: null, tiles: [T("a")] }] })).toBe(true);
    expect(bookAvailable({ state: "live", scenes: [] })).toBe(false);
    expect(bookAvailable({ state: "pending", scenes: [{ title: "a", caption: null, tiles: [T("a")] }] })).toBe(false);
  });
  it("keeps scene order, group pictures only, and runs ordinals on", () => {
    const pages = bookPages([
      { title: "One", caption: "c", tiles: [T("a"), T("b", "portrait"), T("c")] },
      { title: "Empty", caption: null, tiles: [T("d", "portrait")] },
      { title: "Two", caption: null, tiles: [T("e")] },
    ]);
    expect(pages.map((p) => [p.title, p.photoIds.length, p.startIndex])).toEqual([["One", 2, 0], ["Two", 1, 2]]);
  });
});

describe("book page render", () => {
  it("live with scenes: cover, scene pages, no portraits, no other pictures", async () => {
    view.current = {
      ...base,
      state: "live",
      scenes: [
        { title: "The Sleigh Arrives", caption: "Santa pulls in.", tiles: [T("a"), T("b")] },
        { title: "Cocoa Time", caption: null, tiles: [T("c")] },
      ],
      tiles: [T("d"), T("e", "portrait")],
    };
    const html = await render();
    expect(html.indexOf("Santa&#x27;s Workshop photos")).toBeLessThan(html.indexOf("The Sleigh Arrives"));
    expect(html.indexOf("The Sleigh Arrives")).toBeLessThan(html.indexOf("Cocoa Time"));
    expect(html).toContain("?v=full");
    expect(html).not.toContain("?v=thumb");
    expect(html).not.toContain("dddddddd-1111");
    expect(html).not.toContain("eeeeeeee-1111");
    expect(html).not.toContain("Other pictures");
    expect(html).toContain("A copy you save stays on your device.");
    expect([...html.matchAll(/alt="(Group picture \d+)"/g)].map((m) => m[1])).toEqual(["Group picture 1", "Group picture 2", "Group picture 3"]);
    expect(html).not.toContain(TOKEN.repeat(2));
    expect(html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ")).not.toContain("/santas-workshop/c/");
  });
  it("non-live or no scenes redirects to the collage and prints no scene text; unknown token is 404", async () => {
    const scenes = [{ title: "Secret Scene", caption: "Secret", tiles: [T("a")] }];
    for (const v of [{ ...base, state: "pending" as const, scenes }, { ...base, state: "removed" as const, scenes }, { ...base, state: "live" as const, scenes: [] }]) {
      view.current = v;
      await expect(render()).rejects.toThrow(`REDIRECT:/santas-workshop/c/${TOKEN}`);
    }
    view.current = null;
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("book festive print look (2026-12-19)", () => {
  const raw = readFileSync(BOOK, "utf8");
  const css = raw.slice(raw.indexOf("const BOOK_CSS = `"), raw.indexOf("`;", raw.indexOf("const BOOK_CSS = `")));

  it("prints with Background graphics off: the dressing is borders and inline SVG, never a CSS background", () => {
    // The only backgrounds are plain white paper (lost harmlessly when backgrounds are off).
    for (const m of css.match(/background[^;]*;/g) ?? []) expect(m).toMatch(/#fff|white/);
    expect(css).toMatch(/\.sw-book-sheet \{[^}]*border: \d+px dashed #b3122b/);
    expect(css).toMatch(/\.sw-book-bulbs \{[^}]*dotted #f9b222/);
    expect(css).not.toMatch(/background-image|linear-gradient|radial-gradient/);
  });

  it("the Letter sheet arithmetic leaves room for the printer's own margins (iPhone ignores @page margin: 0)", () => {
    const mm = (re: RegExp) => Number(re.exec(css)?.[1]);
    const sheet = mm(/\.sw-book-sheet \{ border-width: [\d.]+mm;[^}]*height: ([\d.]+)mm/);
    const pageMargin = mm(/@page \{ size: Letter; margin: ([\d.]+)(?:mm)?;/);
    const pageTop = mm(/\.sw-book-page \{ break-before: page;[^}]*padding: ([\d.]+)mm/);
    expect(sheet).toBeGreaterThan(0);
    expect(pageMargin).toBe(0);
    // An iPhone adds the printer's own margins and any @page margin on top. A 260 mm page still
    // spilled onto a second sheet on an iPhone (2026-12-19); keep the whole page at or under 235 mm.
    expect(pageTop + sheet).toBeLessThanOrEqual(235);
    // Fixed height with overflow hidden: a page can never grow onto a second sheet.
    expect(css).toMatch(/\.sw-book-sheet \{ border-width: [\d.]+mm;[^}]*overflow: hidden/);
  });

  it("only browsers other than Safari get the full-sheet page, and it still fits a Letter sheet", () => {
    const block = /@supports not \(font: -apple-system-body\) \{([\s\S]*?)\n  \}/.exec(css)?.[1] ?? "";
    const top = Number(/\.sw-book-page \{ padding-top: ([\d.]+)mm/.exec(block)?.[1]);
    const sheet = Number(/\.sw-book-sheet \{ height: ([\d.]+)mm/.exec(block)?.[1]);
    expect(top).toBeGreaterThan(0);
    expect(sheet).toBeGreaterThan(0);
    expect(top + sheet).toBeLessThanOrEqual(272);
  });

  it("one picture fills the page, two stack, three or more go two across with an odd first spanning", async () => {
    view.current = {
      ...base,
      state: "live",
      scenes: [
        { title: "One", caption: null, tiles: [T("a")] },
        { title: "Two", caption: null, tiles: [T("b"), T("c")] },
        { title: "Three", caption: null, tiles: [T("d"), T("e"), T("f")] },
      ],
    };
    const html = await render();
    expect(html).toContain('class="sw-book-grid sw-book-n1"');
    expect(html).toContain('class="sw-book-grid sw-book-n2"');
    expect(html).toContain('class="sw-book-grid sw-book-many"');
    expect(html.match(/sw-book-figure sw-book-feature/g)?.length).toBe(1);
    expect(html).toContain(">Scene 3<");
    // The holly prints: inline SVG, decorative, never print-hidden.
    const svgs = html.match(/<svg[^>]*>/g) ?? [];
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) {
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).not.toContain("sw-noprint");
    }
  });
});
