import { describe, expect, it } from "vitest";
import {
  sanitizeSynopsis,
  synopsisFromPlainText,
} from "@/server/providers/sanitize";

describe("sanitizeSynopsis", () => {
  it("keeps the allowed tags and normalizes <br> variants", () => {
    expect(
      sanitizeSynopsis("<b>Bold</b> and <i>it</i><br><br/><br />end"),
    ).toBe("<b>Bold</b> and <i>it</i><br><br><br>end");
  });

  it.each([
    ["<script>alert(1)</script>", "&lt;script&gt;alert(1)&lt;/script&gt;"],
    ["<img src=x onerror=alert(1)>", "&lt;img src=x onerror=alert(1)&gt;"],
    ['<i onclick="alert(1)">x</i>', "&lt;i onclick=&quot;alert(1)&quot;&gt;x"],
    [
      '<a href="javascript:alert(1)">link</a>',
      "&lt;a href=&quot;javascript:alert(1)&quot;&gt;link&lt;/a&gt;",
    ],
    [
      "&lt;script&gt;alert(1)&lt;/script&gt;",
      "&lt;script&gt;alert(1)&lt;/script&gt;",
    ],
    [
      "&#60;img src=x onerror=alert(1)&#x3E;",
      "&lt;img src=x onerror=alert(1)&gt;",
    ],
  ])("neutralizes %s", (input, expected) => {
    const out = sanitizeSynopsis(input);
    expect(out).toBe(expected);
    expect(out).not.toMatch(/<(?!\/?(i|b|br)>)/);
  });

  it("decodes entities once, so double-encoded text stays text", () => {
    expect(
      sanitizeSynopsis("Tom &amp;amp; Jerry &mdash; &#8220;hi&#8221;"),
    ).toBe("Tom &amp;amp; Jerry — “hi”");
  });

  it("drops closers without an opener and closes tags left open", () => {
    expect(sanitizeSynopsis("</i>a <b>b <i>c")).toBe("a <b>b <i>c</i></b>");
  });

  it("returns null for missing or blank input", () => {
    expect(sanitizeSynopsis(null)).toBeNull();
    expect(sanitizeSynopsis("   ")).toBeNull();
  });
});

describe("synopsisFromPlainText", () => {
  it("escapes everything and turns newlines into <br>", () => {
    expect(synopsisFromPlainText("a <i>b</i>\r\nc & d\n")).toBe(
      "a &lt;i&gt;b&lt;/i&gt;<br>c &amp; d",
    );
  });
});

describe("synopsis editing round trip (admin media form)", () => {
  it("shows stored HTML as text and stores it back unchanged", async () => {
    const { synopsisForEditing, synopsisFromEditing } =
      await import("@/server/providers/sanitize");
    const stored = "He said &quot;hi&quot; &amp; left.<br><br><i>Source: X</i>";
    const text = synopsisForEditing(stored);
    expect(text).toBe('He said "hi" & left.\n\n<i>Source: X</i>');
    expect(synopsisFromEditing(text)).toBe(stored);
    expect(synopsisFromEditing("<script>x</script>")).toBe(
      "&lt;script&gt;x&lt;/script&gt;",
    );
  });
});
