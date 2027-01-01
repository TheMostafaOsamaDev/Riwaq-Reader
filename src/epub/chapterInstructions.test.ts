// @vitest-environment happy-dom
// The shared rule for "what counts as a block-level item". Both the EPUB
// reader and the DOCX flow adapter walk content through this, so the two
// modes agree on what a paragraph is.
import { describe, expect, it } from "vitest";
import { collectInstructions } from "./chapterInstructions";

function bodyOf(html: string): Element {
  const doc = new DOMParser().parseFromString(
    `<!DOCTYPE html><html><body>${html}</body></html>`,
    "text/html",
  );
  return doc.body;
}

describe("collectInstructions", () => {
  it("emits one text instruction per block, in document order", () => {
    const got = collectInstructions(bodyOf("<p>one</p><p>two</p>"));
    expect(got.map((g) => g.inst)).toEqual([
      { kind: "text", text: "one" },
      { kind: "text", text: "two" },
    ]);
  });

  it("reports the element that produced each instruction", () => {
    const body = bodyOf("<p>one</p><p>two</p>");
    const got = collectInstructions(body);
    expect(got[0].node).toBe(body.children[0]);
    expect(got[1].node).toBe(body.children[1]);
  });

  // li is in BLOCK_SELECTOR, so one <ul> block yields one item per <li>.
  // This is the non-1:1 case blockMap exists to absorb.
  it("emits one instruction per list item", () => {
    const got = collectInstructions(bodyOf("<ul><li>a</li><li>b</li></ul>"));
    expect(got.map((g) => g.inst)).toEqual([
      { kind: "text", text: "a" },
      { kind: "text", text: "b" },
    ]);
  });

  it("drops blocks whose text is empty or whitespace", () => {
    const got = collectInstructions(bodyOf("<p>one</p><p>   </p><p></p>"));
    expect(got).toHaveLength(1);
  });

  // EPUB content routinely wraps a figure in a single-purpose paragraph.
  it("unwraps an image that is a block's only content", () => {
    const got = collectInstructions(
      bodyOf('<p><img src="images/img-001.png" alt="a"/></p>'),
    );
    expect(got.map((g) => g.inst)).toEqual([
      { kind: "image", src: "images/img-001.png", alt: "a" },
    ]);
  });

  it("keeps the text of a block that has both text and an image", () => {
    const got = collectInstructions(
      bodyOf('<p>see <img src="i.png"/> here</p>'),
    );
    expect(got.map((g) => g.inst)).toEqual([
      { kind: "text", text: "see here" },
    ]);
  });

  it("collapses runs of whitespace inside a block", () => {
    const got = collectInstructions(bodyOf("<p>one\n\n   two</p>"));
    expect(got[0].inst).toEqual({ kind: "text", text: "one two" });
  });

  it("reports the heading level of a heading block", () => {
    const got = collectInstructions(bodyOf("<h2>Section</h2><p>body</p>"));
    expect(got[0].inst).toEqual({ kind: "text", text: "Section", level: 2 });
    // A body paragraph carries no level at all, so existing saved chapters
    // (which never had the field) keep reading as paragraphs.
    expect(got[1].inst).toEqual({ kind: "text", text: "body" });
  });

  it("reports every heading level it recognises", () => {
    const got = collectInstructions(
      bodyOf("<h1>a</h1><h3>b</h3><h6>c</h6><blockquote>d</blockquote>"),
    );
    expect(
      got.map((g) => ("level" in g.inst ? g.inst.level : undefined)),
    ).toEqual([1, 3, 6, undefined]);
  });

  it("returns nothing for an empty container", () => {
    expect(collectInstructions(bodyOf(""))).toEqual([]);
  });

  const texts = (html: string) =>
    collectInstructions(bodyOf(html)).map((g) =>
      g.inst.kind === "text" ? g.inst.text : `[${g.inst.src}]`,
    );

  // A whole novel can be written this way, and it used to open empty.
  it("reads text that sits straight in a div", () => {
    expect(
      texts("<div><div>one</div><div>two <b>bold</b> end</div></div>"),
    ).toEqual(["one", "two bold end"]);
  });

  it("reads the two halves of a line of poetry", () => {
    expect(
      texts(
        '<p>وقال:</p><div class="poetry"><div><div>أراك عصيَّ الدمعِ</div><div>شيمتُك الصبرُ</div></div></div>',
      ),
    ).toEqual(["وقال:", "أراك عصيَّ الدمعِ", "شيمتُك الصبرُ"]);
  });

  it("keeps loose text in its place among blocks and pictures", () => {
    expect(
      texts(
        '<div>before<p>block</p><span>in <i>a</i> span</span><img src="a.png"/>after</div>',
      ),
    ).toEqual(["before", "block", "in a span", "[a.png]", "after"]);
  });

  it("splits loose text at line breaks, and reads table cells", () => {
    expect(
      texts(
        "<div>one<br>two<table><tr><td>a</td><td>b</td></tr></table></div>",
      ),
    ).toEqual(["one", "two", "a", "b"]);
  });

  it("finds a block wrapped in an inline tag", () => {
    expect(texts("<span>x<p>one</p></span>")).toEqual(["x", "one"]);
  });

  it("leaves out styles and scripts", () => {
    expect(
      texts("<div><style>p{}</style><script>1</script>text</div>"),
    ).toEqual(["text"]);
  });

  it("keeps every picture of a block that has no text", () => {
    expect(texts('<p><img src="a.png"/><img src="b.png"/></p>')).toEqual([
      "[a.png]",
      "[b.png]",
    ]);
  });
});
