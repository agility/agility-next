// Preview response headers (src/previewHeaders.ts, re-exported from src/node.ts).
// Run with `npm test`, which compiles src/ to .test-build/ first.
import { test, describe } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)

process.env.AGILITY_GUID = "test-guid-u"
process.env.AGILITY_LOCALES = "en-us"

const standalone = require("../.test-build/previewHeaders.js")
const node = require("../.test-build/node.js")
const { NextResponse, NextRequest } = require("next/server")

describe("previewResponseHeaders", () => {
	test("noindex and no-referrer", () => {
		assert.deepEqual({ ...standalone.previewResponseHeaders }, {
			"X-Robots-Tag": "noindex, nofollow",
			"Referrer-Policy": "no-referrer",
		})
	})

	test("is frozen", () => {
		assert.ok(Object.isFrozen(standalone.previewResponseHeaders))
	})

	test("node.js re-exports the same helpers", () => {
		assert.equal(node.previewResponseHeaders, standalone.previewResponseHeaders)
		assert.equal(node.applyPreviewHeaders, standalone.applyPreviewHeaders)
		assert.equal(node.isDraftModeRequest, standalone.isDraftModeRequest)
		assert.equal(node.draftModeCookieName, "__prerender_bypass")
	})
})

describe("applyPreviewHeaders", () => {
	test("sets both headers on a Response and returns it", () => {
		const res = new Response("ok")
		const out = standalone.applyPreviewHeaders(res)
		assert.equal(out, res)
		assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow")
		assert.equal(res.headers.get("referrer-policy"), "no-referrer")
	})

	test("on a NextResponse.redirect (307), keeps status and Location", () => {
		const res = standalone.applyPreviewHeaders(NextResponse.redirect("https://example.com/page?preview=1", 307))
		assert.equal(res.status, 307)
		assert.equal(res.headers.get("location"), "https://example.com/page?preview=1")
		assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow")
		assert.equal(res.headers.get("referrer-policy"), "no-referrer")
	})

	test("on NextResponse.next(), the headers are on the response middleware returns", () => {
		const res = standalone.applyPreviewHeaders(NextResponse.next())
		assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow")
		assert.equal(res.headers.get("referrer-policy"), "no-referrer")
		assert.equal(res.headers.get("x-middleware-next"), "1")
	})

	test("replaces an existing value", () => {
		const res = new Response("ok", { headers: { "Referrer-Policy": "unsafe-url", "X-Robots-Tag": "all" } })
		standalone.applyPreviewHeaders(res)
		assert.equal(res.headers.get("referrer-policy"), "no-referrer")
		assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow")
	})

	test("leaves other headers alone", () => {
		const res = new Response("ok", { headers: { "Cache-Control": "private, no-store" } })
		standalone.applyPreviewHeaders(res)
		assert.equal(res.headers.get("cache-control"), "private, no-store")
	})

	test("null is returned unchanged", () => {
		assert.equal(standalone.applyPreviewHeaders(null), null)
	})
})

describe("isDraftModeRequest", () => {
	test("NextRequest with the draft mode cookie", () => {
		const req = new NextRequest("https://example.com/page", { headers: { cookie: "a=1; __prerender_bypass=abc" } })
		assert.equal(standalone.isDraftModeRequest(req), true)
	})

	test("NextRequest without it", () => {
		const req = new NextRequest("https://example.com/page", { headers: { cookie: "a=1; x__prerender_bypass=abc" } })
		assert.equal(standalone.isDraftModeRequest(req), false)
		assert.equal(standalone.isDraftModeRequest(new NextRequest("https://example.com/")), false)
	})

	test("plain Request, read from the cookie header", () => {
		assert.equal(standalone.isDraftModeRequest(new Request("https://example.com/", { headers: { cookie: "__prerender_bypass=abc" } })), true)
		assert.equal(standalone.isDraftModeRequest(new Request("https://example.com/", { headers: { cookie: "other=1" } })), false)
		assert.equal(standalone.isDraftModeRequest(new Request("https://example.com/")), false)
	})

	test("null is not draft mode", () => {
		assert.equal(standalone.isDraftModeRequest(null), false)
	})
})
