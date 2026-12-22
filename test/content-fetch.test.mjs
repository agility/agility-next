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
	const { status = 200, body } = respond(String(url))
	return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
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

test(`content-fetch ${major}.x: a 409 gives notFound and no paths, and logs the server's message`, async () => {
	const message = "This instance is not on the new data model."
	respond = () => ({ status: 409, body: { error: message } })

	const props = await quiet(pageProps)
	assert.equal(props.result.notFound, true)
	assert.ok(props.logged.includes(message), props.logged)

	const paths = await quiet(() => NEW.getAgilityPaths({ preview: false, locales: ["en-us"], defaultLocale: "en-us" }))
	assert.deepEqual(paths.result, [])
})
