import { describe, expect, it } from "vitest";
import { BOOK_PHOTOS_PER_PAGE, bookPages } from "./book-model";
import type { CollageScene } from "./collage-contract";

function scene(title: string, n: number, portraits = 0): CollageScene {
  return {
    title,
    caption: `${title} caption`,
    tiles: [
      ...Array.from({ length: n }, (_, i) => ({ id: `${title}-g${i}`, kind: "group" as const })),
      ...Array.from({ length: portraits }, (_, i) => ({ id: `${title}-p${i}`, kind: "portrait" as const })),
    ],
  };
}

describe("bookPages", () => {
  it("puts a scene that fits on one page", () => {
    const pages = bookPages([scene("A", 3, 2)]);
    expect(pages).toHaveLength(1);
    expect(pages[0].photoIds).toEqual(["A-g0", "A-g1", "A-g2"]);
    expect(pages[0].caption).toBe("A caption");
  });

  it("continues a large scene on further pages, caption on the first only", () => {
    const pages = bookPages([scene("A", BOOK_PHOTOS_PER_PAGE * 2 + 1), scene("B", 1)]);
    expect(pages.map((p) => p.photoIds.length)).toEqual([4, 4, 1, 1]);
    expect(pages.map((p) => p.title)).toEqual(["A", "A", "A", "B"]);
    expect(pages.map((p) => p.caption)).toEqual(["A caption", null, null, "B caption"]);
    expect(pages.map((p) => p.startIndex)).toEqual([0, 4, 8, 9]);
  });

  it("skips scenes with no group pictures", () => {
    expect(bookPages([scene("A", 0, 3)])).toEqual([]);
  });
});
