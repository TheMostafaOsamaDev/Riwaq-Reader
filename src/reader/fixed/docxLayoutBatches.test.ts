// @vitest-environment happy-dom
//
// A long document is laid out a batch at a time.
import { expect, it, vi } from "vitest";
import { createDocxPageSourceFromParts } from "./DocxPageSource";

const html = Array.from({ length: 450 }, (_, i) => `<p>Block ${i}</p>`).join(
  "",
);

it("keeps every block, in order, across batches", async () => {
  const src = await createDocxPageSourceFromParts({
    html,
    dir: "ltr",
    outline: [],
  });
  const host = document.createElement("div");
  const seen: string[] = [];
  for (let i = 0; i < src.pageCount; i++) {
    await src.renderPage(i, host, 1);
    for (const p of host.querySelectorAll("[data-block-id]"))
      seen.push(`${p.getAttribute("data-block-id")} ${p.textContent}`);
  }
  expect(seen).toEqual(
    Array.from({ length: 450 }, (_, i) => `b${i} Block ${i}`),
  );
});

it("stops, and leaves nothing behind, when nobody wants it any more", async () => {
  // Every look at the clock is a slice's worth later, so each batch yields.
  let now = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => {
    now += 100;
    return now;
  });
  const before = document.body.childElementCount;
  const unwanted = new AbortController();
  const opening = createDocxPageSourceFromParts({
    html,
    dir: "ltr",
    outline: [],
    signal: unwanted.signal,
  });
  unwanted.abort();
  await expect(opening).rejects.toThrow();
  expect(document.body.childElementCount).toBe(before);
  clock.mockRestore();
});
