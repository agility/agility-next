// 16.2.2: concurrent reads of the flat sitemap share one request (src/node.ts).
// Run with `npm test`, which compiles src/ to .test-build/ first. No network: global fetch is replaced.
//
// AGILITY_NEXT_BASE=<path to a previous build's node.js> also runs the "same results" suite: every
// sitemap shape below goes through the previous build and this one, and every result must match.
// For example, with main checked out in ../agility-next-base (git worktree add ../agility-next-base main):
//   (cd ../agility-next-base && npm ci && npx tsc --outDir .test-build)
//   AGILITY_NEXT_BASE=../agility-next-base/.test-build/node.js npm test
import { test, describe } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)

process.env.NODE_ENV = "production"
process.env.AGILITY_GUID = "test-guid-u"
process.env.AGILITY_API_FETCH_KEY = "fetch-key"
process.env.AGILITY_API_PREVIEW_KEY = "preview-key"
process.env.AGILITY_LOCALES = "en-us,fr-ca"
process.env.AGILITY_SITEMAP = "website"

const NEW = require("../.test-build/node.js")
const BASE = process.env.AGILITY_NEXT_BASE ? require(process.env.AGILITY_NEXT_BASE) : null

// ---------- fake Fetch API ----------

let sitemaps = {} // locale -> sitemap object | { status } | undefined
let requests = []
let delayMs = 0

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

globalThis.fetch = async (url, init) => {
	url = String(url)
	requests.push({ url, init })
	if (delayMs) await new Promise((r) => setTimeout(r, delayMs))
	let m
	if ((m = url.match(/\/(fetch|preview)\/([^/]+)\/sitemap\/flat\/website$/))) {
		const s = sitemaps[m[2]]
		if (s === undefined) return new Response("not found", { status: 404 })
		if (s && s.__status) return new Response("boom", { status: s.__status })
		return json(s)
	}
	if ((m = url.match(/\/page\/(\d+)\?/))) {
		const pageID = Number(m[1])
		return json({ pageID, title: `Page ${pageID}`, templateName: "Main Template", zones: { MainContentZone: [{ module: "RichTextArea", item: { contentID: 900 + pageID, fields: { text: "x" } } }] } })
	}
	if ((m = url.match(/\/item\/(\d+)\?/))) return json({ contentID: Number(m[1]), fields: { title: `Item ${m[1]}` } })
	return new Response("not found", { status: 404 })
}

const sitemapRequests = () => requests.filter((r) => r.url.includes("/sitemap/flat/"))

const quiet = async (fn) => {
	const { log, warn } = console
	console.log = console.warn = () => {}
	try {
		return await fn()
	} finally {
		console.log = log
		console.warn = warn
	}
}

// ---------- sitemap shapes ----------

const node = (path, pageID, extra = {}) => ({ title: path, name: path.split("/").pop() || "home", pageID, menuText: path, visible: { menu: true, sitemap: true }, path, redirect: null, isFolder: false, ...extra })

const typical = {
	"/home": node("/home", 1),
	"/about": node("/about", 2),
	"/blog": node("/blog", 3),
	"/blog/post-a": node("/blog/post-a", 4, { contentID: 101 }),
	"/blog/post-b": node("/blog/post-b", 4, { contentID: 102 }),
	"/folder": node("/folder", 5, { isFolder: true }),
	"/old": node("/old", 6, { redirect: { url: "~/about", target: "_self" } }),
	"/dup-1": node("/dup-1", 7, { contentID: 200 }),
	"/dup-2": node("/dup-2", 7, { contentID: 200 }),
}

const big = {}
for (let i = 0; i < 20000; i++) big[`/section-${i % 50}/item-${i}`] = node(`/section-${i % 50}/item-${i}`, 10 + (i % 50), { contentID: 5000 + i })

const SHAPES = {
	typical,
	"home is /": { "/": node("/", 1), "/a": node("/a", 2) },
	"home last in id order, first in key order": { "/zeta": node("/zeta", 99), "/alpha": node("/alpha", 1) },
	"contentID as a string": { "/home": node("/home", 1), "/p/x": node("/p/x", 2, { contentID: "101" }) },
	"no optional fields (minimal nodes)": { "/home": { pageID: 1 }, "/x": { pageID: 2, contentID: 7 } },
	"unknown extra properties and nested objects": { "/home": node("/home", 1, { custom: { deep: [1, { x: 2 }] }, seo: null }), "/x/y": node("/x/y", 2, { contentID: 3, tags: ["a"] }) },
	"unicode, encoded, upper case, trailing slash": {
		"/home": node("/home", 1),
		"/café": node("/café", 2),
		"/a%20b": node("/a%20b", 3),
		"/About-Us": node("/About-Us", 4),
		"/trail/": node("/trail/", 5, { contentID: 55 }),
	},
	"only folders and redirects": { "/f": node("/f", 1, { isFolder: true }), "/r": node("/r", 2, { redirect: { url: "https://x.example/", target: "_blank" } }) },
	"empty sitemap {}": {},
	"sitemap 404": undefined,
	"sitemap 500": { __status: 500 },
	"20,000 pages": big,
}

const slugOf = (path) => (path === "/" ? undefined : { slug: path.split("/").filter(Boolean) })

// every call a site makes, for one sitemap shape, through one build
const runAll = async (mod, shape) => {
	const s = SHAPES[shape]
	sitemaps = { "en-us": s, "fr-ca": s }
	const out = {}
	const paths = s && !s.__status ? Object.keys(s) : []
	const pick = paths.length > 200 ? paths.filter((_, i) => i % 997 === 0) : paths
	for (const path of ["/", ...pick, "/does-not-exist"]) {
		for (const preview of [false, true]) {
			let seen
			const props = await quiet(() =>
				mod.getAgilityPageProps({ params: slugOf(path), preview, locale: "en-us", apiOptions: { onSitemapRetrieved: ({ sitemap }) => (seen = sitemap) } })
			).catch((e) => ({ threw: String(e) }))
			out[`props ${path} preview=${preview}`] = props
			out[`onSitemapRetrieved ${path} preview=${preview}`] = seen
		}
	}
	out.paths = await quiet(() => mod.getAgilityPaths({ preview: false, locales: ["en-us", "fr-ca"], defaultLocale: "en-us" })).catch((e) => ({ threw: String(e) }))
	const ids = new Set(paths.map((p) => s[p].contentID).filter((x) => x !== undefined))
	const pickIds = [...ids].filter((_, i) => ids.size < 200 || i % 997 === 0)
	for (const contentID of [...pickIds, 424242, "101"]) {
		for (const locale of [undefined, "fr-ca", "FR-CA", "de-de"]) {
			out[`dynamicURL ${contentID} ${locale}`] = await quiet(() => mod.getDynamicPageURL({ contentID, preview: false, locale })).catch((e) => ({ threw: String(e) }))
		}
	}
	return out
}

// ---------- same results as the previous build ----------

describe("same results as the previous build, for every sitemap shape", { skip: BASE ? false : "set AGILITY_NEXT_BASE to run it" }, () => {
	for (const shape of Object.keys(SHAPES)) {
		test(shape, async () => {
			const before = await runAll(BASE, shape)
			const after = await runAll(NEW, shape)
			assert.deepEqual(after, before)
		})
	}

	test("the sitemap request is sent with the same cache options (tags, revalidate, no-store in preview)", async () => {
		sitemaps = { "en-us": typical }
		const shapeOf = async (mod) => {
			requests = []
			await quiet(() => mod.getAgilityPageProps({ params: { slug: ["about"] }, preview: false, locale: "en-us" }))
			await quiet(() => mod.getAgilityPageProps({ params: { slug: ["about"] }, preview: true, locale: "en-us" }))
			return sitemapRequests().map((r) => ({ url: r.url, init: { ...r.init, headers: r.init.headers } }))
		}
		assert.deepEqual(await shapeOf(NEW), await shapeOf(BASE))
	})
})

// ---------- the fix ----------

const concurrentRenders = async (mod, n, preview = false) => {
	const paths = Object.keys(typical)
	return quiet(() => Promise.all(Array.from({ length: n }, (_, i) => mod.getAgilityPageProps({ params: { slug: paths[i % paths.length].split("/").filter(Boolean) }, preview, locale: "en-us" }))))
}

describe("concurrent requests share one sitemap read", () => {
	test("20 concurrent renders: 1 sitemap request (the previous build sends 20)", async () => {
		sitemaps = { "en-us": typical }
		delayMs = 20
		try {
			requests = []
			const results = await concurrentRenders(NEW, 20)
			assert.equal(sitemapRequests().length, 1)
			assert.ok(results.every((r) => !r.notFound))
			if (BASE) {
				requests = []
				await concurrentRenders(BASE, 20)
				assert.equal(sitemapRequests().length, 20)
			}
		} finally {
			delayMs = 0
		}
	})

	test("nothing is kept once the read is done: the next request reads again", async () => {
		sitemaps = { "en-us": typical }
		requests = []
		await concurrentRenders(NEW, 5)
		await concurrentRenders(NEW, 5)
		assert.equal(sitemapRequests().length, 2)
	})

	test("a changed sitemap is seen by the next request (revalidation still works)", async () => {
		sitemaps = { "en-us": typical }
		const a = await quiet(() => NEW.getAgilityPageProps({ params: { slug: ["new-page"] }, preview: false, locale: "en-us" }))
		assert.equal(a.notFound, true)
		sitemaps = { "en-us": { ...typical, "/new-page": node("/new-page", 77) } }
		const b = await quiet(() => NEW.getAgilityPageProps({ params: { slug: ["new-page"] }, preview: false, locale: "en-us" }))
		assert.equal(b.notFound, false)
		assert.equal(b.sitemapNode.pageID, 77)
	})

	test("live and preview, and each locale, are separate reads", async () => {
		sitemaps = { "en-us": typical, "fr-ca": { "/accueil": node("/accueil", 1) } }
		delayMs = 20
		try {
			requests = []
			const [live, prev, fr] = await quiet(() =>
				Promise.all([
					NEW.getAgilityPageProps({ params: { slug: ["about"] }, preview: false, locale: "en-us" }),
					NEW.getAgilityPageProps({ params: { slug: ["about"] }, preview: true, locale: "en-us" }),
					NEW.getAgilityPageProps({ params: { slug: ["accueil"] }, preview: false, locale: "fr-ca" }),
				])
			)
			assert.equal(sitemapRequests().length, 3)
			assert.ok(sitemapRequests().some((r) => r.url.includes("/preview/en-us/")))
			assert.equal(live.sitemapNode.pageID, 2)
			assert.equal(prev.sitemapNode.pageID, 2)
			assert.equal(fr.sitemapNode.pageID, 1)
		} finally {
			delayMs = 0
		}
	})

	test("a failed read is shared by the requests waiting on it, and the next request tries again", async () => {
		sitemaps = { "en-us": { __status: 500 } }
		delayMs = 20
		try {
			requests = []
			const failed = await concurrentRenders(NEW, 5)
			assert.equal(sitemapRequests().length, 1)
			assert.ok(failed.every((r) => r.notFound)) // as before: content-fetch returns undefined for a 500
			sitemaps = { "en-us": typical }
			const ok = await quiet(() => NEW.getAgilityPageProps({ params: { slug: ["about"] }, preview: false, locale: "en-us" }))
			assert.equal(sitemapRequests().length, 2)
			assert.equal(ok.notFound, false)
		} finally {
			delayMs = 0
		}
	})

	test("callers can't change each other's data: sitemapNode and onSitemapRetrieved get copies", async () => {
		sitemaps = { "en-us": typical }
		delayMs = 20
		try {
			const [a, b, c] = await quiet(() =>
				Promise.all([
					NEW.getAgilityPageProps({
						params: { slug: ["about"] },
						preview: false,
						locale: "en-us",
						apiOptions: {
							onSitemapRetrieved: ({ sitemap }) => {
								sitemap["/about"].title = "changed by a callback"
								delete sitemap["/blog"]
							},
						},
					}),
					NEW.getAgilityPageProps({ params: { slug: ["about"] }, preview: false, locale: "en-us" }),
					NEW.getAgilityPageProps({ params: { slug: ["blog"] }, preview: false, locale: "en-us" }),
				])
			)
			a.sitemapNode.title = "changed by a caller"
			a.sitemapNode.visible.menu = false
			assert.equal(b.sitemapNode.title, "/about")
			assert.equal(b.sitemapNode.visible.menu, true)
			assert.equal(a.notFound, false)
			assert.equal(c.notFound, false) // the callback deleted /blog from its copy only
		} finally {
			delayMs = 0
		}
	})

	test("getAgilityPaths and getDynamicPageURL share the read with page renders", async () => {
		sitemaps = { "en-us": typical, "fr-ca": typical }
		delayMs = 20
		try {
			requests = []
			const [, paths, url] = await quiet(() =>
				Promise.all([
					concurrentRenders(NEW, 5),
					NEW.getAgilityPaths({ preview: false, locales: ["en-us"], defaultLocale: "en-us" }),
					NEW.getDynamicPageURL({ contentID: 102, preview: false }),
				])
			)
			assert.equal(sitemapRequests().length, 1)
			assert.ok(paths.includes("/blog/post-b"))
			assert.equal(url, "/blog/post-b")
		} finally {
			delayMs = 0
		}
	})
})
