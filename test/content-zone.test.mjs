// A zone entry can come back from the Fetch API without its item. ContentZone skips it and renders the rest,
// and getAgilityPageProps doesn't ask for its custom data. Run with `npm test`. No network: global fetch is replaced.
import { test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)

process.env.NODE_ENV = "production"
process.env.AGILITY_GUID = "test-guid-u"
process.env.AGILITY_API_FETCH_KEY = "fetch-key"
process.env.AGILITY_API_PREVIEW_KEY = "preview-key"

const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")
const { ContentZone } = require("../.test-build/ContentZone.js")
const { getAgilityPageProps } = require("../.test-build/node.js")

const Heading = ({ module, customData }) => React.createElement("h2", null, module.fields.title, customData)
const getModule = (name) => (name === "Heading" ? Heading : null)

const heading = (contentID, title) => ({ module: "Heading", item: { contentID, properties: { definitionName: "Heading" }, fields: { title } } })
const nullItem = { module: "Heading", item: null }
const undefinedItem = { module: "Heading", item: undefined }
const missingItem = { module: "Heading" }

// renders the zone and returns its HTML and anything logged with console.warn
const render = (entries, props = {}) => {
	const { warn } = console
	const warnings = []
	console.warn = (...args) => warnings.push(args.join(" "))
	try {
		const html = renderToStaticMarkup(React.createElement(ContentZone, { name: "Main", page: { zones: { Main: entries } }, getModule, ...props }))
		return { html, warnings }
	} finally {
		console.warn = warn
	}
}

for (const [label, entry] of [["null", nullItem], ["undefined", undefinedItem], ["missing", missingItem]]) {
	test(`ContentZone: an entry whose item is ${label} renders nothing, with no warning in production`, () => {
		assert.deepEqual(render([entry]), { html: "", warnings: [] })
	})
}

test("ContentZone: an entry with no item and no module name renders nothing", () => {
	assert.equal(render([{ module: null, item: null }]).html, "")
})

test("ContentZone: an entry with no item is skipped even if its component isn't registered", () => {
	assert.equal(render([{ module: "Unknown", item: null }]).html, "")
})

test("ContentZone: a zone where every entry has no item renders empty", () => {
	assert.equal(render([nullItem, undefinedItem, missingItem, nullItem]).html, "")
})

test("ContentZone: in a mixed zone, the entries with an item render in order", () => {
	const { html } = render([nullItem, heading(1, "one"), undefinedItem, heading(2, "two"), nullItem, heading(3, "three")])
	assert.equal(html, "<h2>one</h2><h2>two</h2><h2>three</h2>")
})

test("ContentZone: in development, one warning names the zone and the component", () => {
	const { html, warnings } = render([heading(1, "one"), nullItem], { isDevelopmentMode: true })
	assert.equal(html, "<h2>one</h2>")
	assert.equal(warnings.length, 1)
	assert.match(warnings[0], /'Heading'.*'Main'/)
})

test("ContentZone: entries with an item are unchanged", () => {
	assert.equal(render([heading(1, "one")]).html, "<h2>one</h2>")
	// module name read from the item when the entry has none
	assert.equal(render([{ ...heading(1, "one"), module: null }]).html, "<h2>one</h2>")
	// an unregistered component still throws on live and shows a message in preview
	const unknown = { ...heading(1, "one"), module: "Unknown" }
	assert.throws(() => render([unknown]), /Component for Unknown was not found/)
	assert.match(render([unknown], { isPreview: true }).html, /was not found in the Agility Modules list/)
})

test("getAgilityPageProps: getCustomInitialProps runs only for entries with an item, and the page renders", async () => {
	const page = { pageID: 2, templateName: "Main Template", zones: { Main: [nullItem, heading(1, "one"), missingItem] } }
	const { fetch } = globalThis
	const { log } = console
	globalThis.fetch = async (url) =>
		new Response(JSON.stringify(String(url).includes("/sitemap/flat/") ? { "/about": { pageID: 2 } } : page), { headers: { "content-type": "application/json" } })
	console.log = () => {}

	const called = []
	const WithData = (props) => Heading(props)
	WithData.getCustomInitialProps = async ({ item }) => {
		called.push(item.contentID)
		return "!"
	}
	try {
		const props = await getAgilityPageProps({ params: { slug: ["about"] }, preview: false, locale: "en-us", getModule: () => WithData })
		assert.deepEqual(called, [1])
		assert.equal(props.page.zones.Main.length, 3)
		assert.equal(render(props.page.zones.Main, { getModule: () => WithData }).html, "<h2>one!</h2>")
	} finally {
		globalThis.fetch = fetch
		console.log = log
	}
})
