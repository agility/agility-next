// Tests for the source setting (src/source.ts). Run with `npm test`, which compiles src/ to
// .test-build/ first.
import { test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const { getAgilitySourceHeaders, isValidAgilitySource, AGILITY_SOURCE_HEADER } = require("../.test-build/source.js")

const withWarnings = (fn) => {
	const warned = []
	const original = console.warn
	console.warn = (...args) => warned.push(args.join(" "))
	try {
		return { result: fn(), warned }
	} finally {
		console.warn = original
	}
}

test("a valid source becomes the Agility-Source header", () => {
	assert.equal(AGILITY_SOURCE_HEADER, "Agility-Source")
	assert.deepEqual(getAgilitySourceHeaders("prod-website"), { "Agility-Source": "prod-website" })
	assert.deepEqual(getAgilitySourceHeaders("build:nightly/v2.1 eu"), { "Agility-Source": "build:nightly/v2.1 eu" })
	const longest = "Ab0 _.:/-".repeat(8).slice(0, 64)
	assert.equal(longest.length, 64)
	assert.deepEqual(getAgilitySourceHeaders(longest), { "Agility-Source": longest })
})

test("no source means no header", () => {
	for (const value of [undefined, null, ""]) assert.deepEqual(getAgilitySourceHeaders(value), {})
})

test("an invalid source sends no header and warns once per value", () => {
	const { result, warned } = withWarnings(() => [
		getAgilitySourceHeaders("a".repeat(65)),
		getAgilitySourceHeaders("a".repeat(65)),
		getAgilitySourceHeaders("<script>"),
	])
	for (const headers of result) assert.deepEqual(headers, {})
	assert.equal(warned.length, 2)
	assert.ok(!warned.join("").includes("<script>"), "the warning never echoes the value")
})

test("isValidAgilitySource follows the documented shape", () => {
	for (const ok of ["", "prod-website", "ios-app", "a.b:c/d_e f"]) assert.equal(isValidAgilitySource(ok), true, ok)
	for (const bad of ["a".repeat(65), "prod\"site", "a,b", "prod\nsite", "prodé", 42, null, undefined]) {
		assert.equal(isValidAgilitySource(bad), false, String(bad))
	}
})
