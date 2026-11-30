// The `source` setting: names the app that makes the Fetch API requests ("prod-website",
// "staging-website", "build:nightly"), so API usage can be reported by where it comes from.
// Sent on every request as the Agility-Source header. A label, not a credential: it never changes
// what the API returns or how it is cached.

/** The request header that carries the source. */
export const AGILITY_SOURCE_HEADER = "Agility-Source"

/** At most 64 characters of letters, digits, space and _ . : / - */
const SOURCE_PATTERN = /^[A-Za-z0-9 _.:/-]{0,64}$/

/** True when the value can be sent as the source. "" is valid and means "not set". */
export function isValidAgilitySource(value: unknown): value is string {
	return typeof value === "string" && SOURCE_PATTERN.test(value)
}

let warnedFor: string | undefined

/**
 * The headers that carry the source: `{ "Agility-Source": source }`, or `{}` when there is none.
 * An invalid value is left out with one console warning (it is often an environment variable, and a
 * bad label should not break a build or a page).
 */
export function getAgilitySourceHeaders(source: string | null | undefined): Record<string, string> {
	if (source === undefined || source === null || source === "") return {}
	if (!isValidAgilitySource(source)) {
		if (warnedFor !== source) {
			warnedFor = source
			console.warn(
				`AgilityCMS => AGILITY_SOURCE / source is ignored: it must be at most 64 characters of letters, digits, spaces and _ . : / - (e.g. "prod-website").`
			)
		}
		return {}
	}
	return { [AGILITY_SOURCE_HEADER]: source }
}
