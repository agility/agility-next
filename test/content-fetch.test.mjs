// The package accepts @agility/content-fetch 2.x (Classic sites) and 3.x (new data model). Run with `npm test`;
// it checks whichever one is installed. No network: global fetch is replaced.
import { test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"

const require = createRequire(import.meta.url)

process.env.NODE_ENV = "production"
process.env.AGILITY_GUID = "test-guid-u"
process.env.AGILITY_API_FETCH_KEY = "fetch-key"
process.env.AGILITY_API_PREVIEW_KEY = "preview-key"

const NEW = require("../.test-build/node.js")

// the package.json isn't in content-fetch's exports map, so find it from the main file
const major = Number(JSON.parse(readFileSync(join(dirname(require.resolve("@agility/content-fetch")), "../package.json"), "utf8")).version.split(".")[0])
const base = major >= 3 ? "https://api.aglty.io/v3/test-guid-u/fetch/" : "https://api.aglty.io/test-guid-u/fetch/"

let requests = []
let respond
globalThis.fetch = async (url) => {
	requests.push(String(url))
	const { status = 200, body, text, fail } = respond(String(url))
	if (fail) throw new Error("socket hang up")
	return new Response(text ?? JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

const quiet = async (fn) => {
	const { log, warn, error } = console
	const logged = []
	console.log = console.warn = () => {}
	console.error = (...args) => logged.push(args.join(" "))
	try {
		return { result: await fn(), logged: logged.join("\n") }
	} finally {
		Object.assign(console, { log, warn, error })
	}
}

const pageProps = () => NEW.getAgilityPageProps({ params: { slug: ["about"] }, preview: false, locale: "en-us" })

test(`content-fetch ${major}.x: a page is read from ${base}`, async () => {
	requests = []
	respond = (url) => url.includes("/sitemap/flat/")
		? { body: { "/about": { pageID: 2, contentID: 7 } } }
		: url.includes("/page/")
			? { body: { pageID: 2, templateName: "Main Template", zones: {} } }
			: { body: { contentID: 7, fields: {} } }

	const { result } = await quiet(pageProps)

	assert.equal(result.notFound, false)
	assert.equal(requests.length, 3)
	for (const url of requests) assert.ok(url.startsWith(base), url)
})

// ---------- 409, and everything else ----------

const message = "This instance is not on the new data model. Use the v1 routes or the 2.x SDK, or upgrade the instance."
const refused = { status: 409, body: { error: message } }

// each kind of read the package makes, and the URL that identifies it
const kinds = { sitemap: "/sitemap/flat/", page: "/page/", item: "/item/", list: "/list/" }

// every request succeeds except the ones of `kind`
const answering = (kind, answer) => (url) => {
	if (kind && url.includes(kinds[kind])) return answer
	if (url.includes(kinds.sitemap)) return { body: { "/about": { pageID: 2, contentID: 7 } } }
	if (url.includes(kinds.page)) return { body: { pageID: 2, templateName: "Main Template", zones: { Main: [{ module: "List", item: {} }] } } }
	if (url.includes(kinds.list)) return { body: { items: [] } }
	return { body: { contentID: 7, fields: {} } }
}

const listInit = async ({ agility, languageCode }) => ({ list: (await agility.getContentList({ referenceName: "posts", languageCode })) ?? "none" })

const propsWith = (extra) => () => NEW.getAgilityPageProps({ params: { slug: ["about"] }, preview: false, locale: "en-us", ...extra })
const paths = () => NEW.getAgilityPaths({ preview: false, locales: ["en-us"], defaultLocale: "en-us" })
const dynamicURL = () => NEW.getDynamicPageURL({ contentID: 7, preview: false })
const moduleProps = propsWith({ getModule: () => ({ getCustomInitialProps: listInit }) })
const globalProps = propsWith({ globalComponents: { header: { getCustomInitialProps: listInit } } })

const reads = [
	["getAgilityPageProps: sitemap", "sitemap", pageProps],
	["getAgilityPageProps: page", "page", pageProps],
	["getAgilityPageProps: dynamic page item", "item", pageProps],
	["getAgilityPageProps: module getCustomInitialProps", "list", moduleProps],
	["getAgilityPageProps: global getCustomInitialProps", "list", globalProps],
	["getAgilityPaths", "sitemap", paths],
	["getDynamicPageURL", "sitemap", dynamicURL],
]

for (const [name, kind, read] of reads) {
	test(`content-fetch ${major}.x: ${name}: a 409 ${major >= 3 ? "throws AgilityDataModelError" : "is handled as before"}`, async () => {
		respond = answering(kind, refused)
		if (major < 3) {
			// 2.x never calls /v3/, so it never gets this 409; if it did, nothing changes
			const as404 = await outcome(read)
			respond = answering(kind, { status: 404, body: {} })
			assert.deepEqual(as404, await outcome(read))
			return
		}
		await assert.rejects(() => quiet(read), (error) => {
			assert.ok(error instanceof NEW.AgilityDataModelError, String(error))
			assert.equal(error.name, "AgilityDataModelError")
			assert.equal(error.status, 409)
			assert.equal(error.serverMessage, message)
			assert.ok(error.url.startsWith(base) && error.url.includes(kinds[kind]), error.url)
			assert.ok(error.message.includes(message), error.message)
			assert.ok(error.message.includes("Upgrade the instance"), error.message)
			assert.ok(error.message.includes("@agility/content-fetch@^2"), error.message)
			return true
		})
	})
}

// what the read gave: a result, or that it threw
async function outcome(read) {
	try {
		return { result: (await quiet(read)).result }
	} catch (error) {
		return { threw: error.constructor.name }
	}
}

// the same client with no wrapper gives `undefined` for all of these, so a 404 is the reference
const failures = {
	500: { status: 500, body: { error: "boom" } },
	503: { status: 503, body: { error: "try again" } },
	"network error": { fail: true },
	"body that isn't JSON": { text: "<html>" },
}

for (const [name, kind, read] of reads) {
	test(`content-fetch ${major}.x: ${name}: 500, 503, a network error and bad JSON give what a 404 gives`, async () => {
		respond = answering(kind, { status: 404, body: {} })
		const notFound = await outcome(read)
		assert.notEqual(notFound.threw, "AgilityDataModelError")
		for (const [failure, answer] of Object.entries(failures)) {
			respond = answering(kind, answer)
			assert.deepEqual(await outcome(read), notFound, failure)
		}
	})
}

test(`content-fetch ${major}.x: a 404 gives what it always did`, async () => {
	const get = async (kind, read) => {
		respond = answering(kind, { status: 404, body: {} })
		return outcome(read)
	}
	assert.equal((await get("sitemap", pageProps)).result.notFound, true)
	assert.equal((await get("page", pageProps)).result.notFound, true)
	assert.equal((await get("item", pageProps)).result.dynamicPageItem, undefined)
	assert.equal((await get("list", moduleProps)).result.page.zones.Main[0].customData.list, "none")
	assert.equal((await get("list", globalProps)).result.globalData.header.list, "none")
	assert.deepEqual((await get("sitemap", paths)).result, [])
	assert.deepEqual(await get("sitemap", dynamicURL), { threw: "TypeError" })
})

test(`content-fetch ${major}.x: the client handed to calling code keeps its own throwOnError setting`, async () => {
	let config
	const read = propsWith({
		globalComponents: {
			header: {
				getCustomInitialProps: async ({ agility, languageCode }) => {
					config = { ...agility.config }
					agility.config.throwOnError = true
					return agility.getContentList({ referenceName: "posts", languageCode })
				},
			},
		},
	})
	respond = answering("list", { status: 500, body: {} })
	const result = await outcome(read)
	assert.equal(config.throwOnError, undefined)
	// 2.x ignores the setting; 3.x throws, and the package wraps it as it always did
	assert.equal(result.threw, major >= 3 ? "Error" : undefined)
})
