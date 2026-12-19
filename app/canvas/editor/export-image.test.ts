import { describe, expect, it } from "vitest"

import { fitScale, MAX_SIDE, slug, svgWrap, urlsIn } from "./export-image"

describe("image export, the pure parts (export-image.ts)", () => {
  it("makes a safe file name", () => {
    expect(slug("Frame 1")).toBe("frame-1")
    expect(slug("  Profile card · cover!  ")).toBe("profile-card-cover")
    expect(slug("../../etc/passwd")).toBe("etc-passwd")
    expect(slug("")).toBe("export")
    expect(slug("x".repeat(100)).length).toBe(40)
  })

  it("keeps the scale when the image fits", () => {
    expect(fitScale(400, 300, 2)).toBe(2)
    expect(fitScale(400, 300, 3)).toBe(3)
  })
  it("lowers the scale so no side passes the cap", () => {
    const s = fitScale(5000, 100, 3)
    expect(s).toBeLessThan(3)
    expect(5000 * s).toBeLessThanOrEqual(MAX_SIDE)
    expect(fitScale(100, 9000, 1)).toBeLessThan(1)
  })

  it("finds the URLs in a background-image value", () => {
    expect(urlsIn('url("a.png")')).toEqual(["a.png"])
    expect(urlsIn("url('b.png'), url(c.png)")).toEqual(["b.png", "c.png"])
    expect(urlsIn("url(blob:http://x/abc)")).toEqual(["blob:http://x/abc"])
    expect(urlsIn("linear-gradient(red, blue)")).toEqual([])
  })
  it("leaves data URLs alone", () => {
    expect(urlsIn('url("data:image/png;base64,AAAA")')).toEqual([])
  })

  it("wraps markup in an SVG of that size", () => {
    const svg = svgWrap("<span>hi</span>", 320, 200, "a > b { color: red }")
    expect(svg).toContain('width="320" height="200" viewBox="0 0 320 200"')
    expect(svg).toContain("<foreignObject")
    expect(svg).toContain("<span>hi</span>")
    // Styles are escaped so the whole is well-formed XML.
    expect(svg).toContain("a &gt; b { color: red }")
    expect(svgWrap("<i/>", 1, 1, "")).not.toContain("<style>")
  })
})
