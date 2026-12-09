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
	test("noindex, same-origin referrer, private no-store", () => {
		assert.deepEqual({ ...standalone.previewResponseHeaders }, {
			"X-Robots-Tag": "noindex, nofollow",
			"Referrer-Policy": "same-origin",
			"Cache-Control": "private, no-store",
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
		assert.equal(res.headers.get("referrer-policy"), "same-origin")
		assert.equal(res.headers.get("cache-control"), "private, no-store")
	})

	test("on a NextResponse.redirect (307), keeps status and Location", () => {
		const res = standalone.applyPreviewHeaders(NextResponse.redirect("https://example.com/page?preview=1", 307))
		assert.equal(res.status, 307)
		assert.equal(res.headers.get("location"), "https://example.com/page?preview=1")
		assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow")
		assert.equal(res.headers.get("referrer-policy"), "same-origin")
	})

	test("on NextResponse.next(), the headers are on the response middleware returns", () => {
		const res = standalone.applyPreviewHeaders(NextResponse.next())
		assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow")
		assert.equal(res.headers.get("referrer-policy"), "same-origin")
		assert.equal(res.headers.get("x-middleware-next"), "1")
	})

	test("entryRedirect: no-referrer on the entry redirect, everything else the same", () => {
		const res = standalone.applyPreviewHeaders(NextResponse.redirect("https://example.com/page?preview=1", 307), { entryRedirect: true })
		assert.equal(res.headers.get("referrer-policy"), "no-referrer")
		assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow")
		assert.equal(res.headers.get("cache-control"), "private, no-store")
		assert.equal(res.status, 307)
		assert.equal(standalone.previewResponseHeaders["Referrer-Policy"], "same-origin")
	})

	test("entryRedirect on a Node ServerResponse", async () => {
		const http = await import("node:http")
		const res = new http.ServerResponse(new http.IncomingMessage(null))
		standalone.applyPreviewHeaders(res, { entryRedirect: true })
		assert.equal(res.getHeader("referrer-policy"), "no-referrer")
	})

	test("entryRedirect: only true changes the policy", () => {
		for (const entryRedirect of [false, "false", "true", 1, undefined]) {
			const res = standalone.applyPreviewHeaders(new Response("ok"), { entryRedirect })
			assert.equal(res.headers.get("referrer-policy"), "same-origin", String(entryRedirect))
		}
	})

	test("replaces an existing value", () => {
		const res = new Response("ok", { headers: { "Referrer-Policy": "unsafe-url", "X-Robots-Tag": "all" } })
		standalone.applyPreviewHeaders(res)
		assert.equal(res.headers.get("referrer-policy"), "same-origin")
		assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow")
	})

	test("replaces a shared-cache Cache-Control", () => {
		const res = new Response("ok", { headers: { "Cache-Control": "s-maxage=60, stale-while-revalidate" } })
		standalone.applyPreviewHeaders(res)
		assert.equal(res.headers.get("cache-control"), "private, no-store")
	})

	test("leaves other headers alone", () => {
		const res = new Response("ok", { headers: { "Content-Type": "text/plain", "Set-Cookie": "a=1" } })
		standalone.applyPreviewHeaders(res)
		assert.equal(res.headers.get("content-type"), "text/plain")
		assert.equal(res.headers.get("set-cookie"), "a=1")
	})

	test("Node ServerResponse (Pages Router res): uses setHeader", async () => {
		const http = await import("node:http")
		const res = new http.ServerResponse(new http.IncomingMessage(null))
		assert.equal(standalone.applyPreviewHeaders(res), res)
		assert.equal(res.getHeader("x-robots-tag"), "noindex, nofollow")
		assert.equal(res.getHeader("referrer-policy"), "same-origin")
		assert.equal(res.getHeader("cache-control"), "private, no-store")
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

	test("Node IncomingMessage / NextApiRequest: plain headers and cookies objects", () => {
		assert.equal(standalone.isDraftModeRequest({ headers: { cookie: "a=1; __prerender_bypass=abc" } }), true)
		assert.equal(standalone.isDraftModeRequest({ headers: { cookie: "a=1" } }), false)
		assert.equal(standalone.isDraftModeRequest({ headers: {} }), false)
		assert.equal(standalone.isDraftModeRequest({ cookies: { __prerender_bypass: "abc" }, headers: {} }), true)
		assert.equal(standalone.isDraftModeRequest({ cookies: {}, headers: { cookie: "__prerender_bypass=abc" } }), true)
		assert.equal(standalone.isDraftModeRequest({ cookies: {}, headers: {} }), false)
	})

	test("null is not draft mode", () => {
		assert.equal(standalone.isDraftModeRequest(null), false)
	})
})
