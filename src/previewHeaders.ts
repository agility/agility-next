/**
 * Response headers for preview (Next.js draft mode) responses.
 *
 * A preview page shows unpublished content, and the link that opened it may carry a preview key.
 * These headers keep preview pages out of search engines and stop the page's URL from being sent
 * to other sites in the Referer header.
 *
 * This module has no dependencies, so it can be imported from middleware (`proxy.ts`) on the
 * Node.js or Edge runtime: `@agility/nextjs/previewHeaders`, or through `@agility/nextjs/node`.
 */

/** The headers every preview response should send. */
export const previewResponseHeaders: Readonly<Record<string, string>> = Object.freeze({
	"X-Robots-Tag": "noindex, nofollow",
	"Referrer-Policy": "no-referrer",
})

/** The cookie Next.js sets while draft mode is on (`draftMode().enable()`). */
export const draftModeCookieName = "__prerender_bypass"

/**
 * Sets the preview headers on a response (a `Response`, `NextResponse`, or anything with a
 * `headers` object that has `set`), replacing any existing values, and returns the same response.
 *
 * Use it on the preview entry route's redirect, the preview exit route, and in middleware for
 * every request made while draft mode is on (see `isDraftModeRequest`).
 */
export function applyPreviewHeaders<T extends { headers: { set(name: string, value: string): void } }>(response: T): T {
	if (!response || !response.headers) return response
	Object.keys(previewResponseHeaders).forEach((name) => {
		response.headers.set(name, previewResponseHeaders[name])
	})
	return response
}

/**
 * Whether a request was made in draft mode, judged by the presence of the draft mode cookie.
 * Works in middleware, where `draftMode()` isn't available. It doesn't check that the cookie is
 * valid, so only use it for things that are safe to apply to anyone, such as the preview headers.
 */
export function isDraftModeRequest(request: {
	cookies?: { has(name: string): boolean }
	headers?: { get(name: string): string | null }
}): boolean {
	if (!request) return false
	if (request.cookies && typeof request.cookies.has === "function") {
		return request.cookies.has(draftModeCookieName)
	}
	const cookieHeader = request.headers && request.headers.get("cookie")
	if (!cookieHeader) return false
	return cookieHeader.split(";").some((part) => part.split("=")[0].trim() === draftModeCookieName)
}
