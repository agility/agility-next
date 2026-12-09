/**
 * Response headers for preview (Next.js draft mode) responses.
 *
 * A preview page shows unpublished content, and the link that opened it may carry a preview key.
 * These headers keep preview pages out of search engines, stop the page's URL from being sent
 * to other sites in the Referer header, and keep preview responses out of shared caches.
 *
 * This module has no dependencies, so it can be imported from middleware (`proxy.ts`) on the
 * Node.js or Edge runtime: `@agility/nextjs/previewHeaders`, or through `@agility/nextjs/node`.
 */

/**
 * The headers every preview response should send.
 *
 * `Cache-Control: private, no-store` matters in middleware: `isDraftModeRequest` only checks that
 * the draft mode cookie is present, so a request with a made-up cookie gets the live page. Without
 * it, a CDN that ignores cookies could cache that live page with `noindex` and serve it to everyone.
 * Next.js already sends a private, no-store `Cache-Control` on real draft mode pages.
 *
 * `Referrer-Policy: same-origin` means browsers don't send the preview page's URL to other sites in
 * the Referer header, while requests to the site itself keep their Referer and `Origin`.
 * (`no-referrer` would make browsers send `Origin: null` on same-origin POSTs, which breaks Server
 * Actions and Origin checks.) The site's own pages and scripts still see the URL, so a preview key
 * must not stay in it: see `entryRedirect` on `applyPreviewHeaders`.
 */
export const previewResponseHeaders: Readonly<Record<string, string>> = Object.freeze({
	"X-Robots-Tag": "noindex, nofollow",
	"Referrer-Policy": "same-origin",
	"Cache-Control": "private, no-store",
})

/** The cookie Next.js sets while draft mode is on (`draftMode().enable()`). */
export const draftModeCookieName = "__prerender_bypass"

/** A Web `Response`/`NextResponse` (`headers.set`), or a Node `ServerResponse` (`setHeader`). */
export type PreviewHeadersTarget =
	| { headers: { set(name: string, value: string): void } }
	| { setHeader(name: string, value: string): unknown }

export interface ApplyPreviewHeadersOptions {
	/**
	 * Set on the preview entry route's redirect: the one that leaves the URL carrying the preview key
	 * for the page's clean URL. It sends `Referrer-Policy: no-referrer` instead of `same-origin`, so
	 * the key URL isn't passed on as the clean page's Referer (where `document.referrer`, and any
	 * script on the page, would see it). The redirect is a GET navigation, so `Origin` isn't affected.
	 */
	entryRedirect?: boolean
}

/**
 * Sets the preview headers on a response, replacing any existing values, and returns the same
 * response. Takes a `Response` or `NextResponse` (App Router route handlers and middleware), or a
 * Node `ServerResponse` (`res` in a Pages Router API route; call it before sending).
 *
 * Use it on the preview entry route's redirect (with `{ entryRedirect: true }`), the preview exit
 * route, and in middleware for every request made while draft mode is on (see `isDraftModeRequest`).
 */
export function applyPreviewHeaders<T extends PreviewHeadersTarget>(response: T, options?: ApplyPreviewHeadersOptions): T {
	if (!response) return response
	const target = response as any
	Object.keys(previewResponseHeaders).forEach((name) => {
		const value = name === "Referrer-Policy" && options && options.entryRedirect ? "no-referrer" : previewResponseHeaders[name]
		if (target.headers && typeof target.headers.set === "function") {
			target.headers.set(name, value)
		} else if (typeof target.setHeader === "function") {
			target.setHeader(name, value)
		}
	})
	return response
}

/**
 * Whether a request was made in draft mode, judged by the presence of the draft mode cookie.
 * Works in middleware, where `draftMode()` isn't available. Takes a `NextRequest`, a `Request`,
 * or a Node `IncomingMessage` / `NextApiRequest`.
 *
 * It doesn't check that the cookie is valid: anyone can send one. Use it only for things that do
 * no harm on a live response, such as `applyPreviewHeaders` (whose `Cache-Control: private,
 * no-store` keeps such a response out of shared caches), never to decide access.
 */
export function isDraftModeRequest(request: {
	cookies?: { has(name: string): boolean } | Record<string, string | undefined>
	headers?: { get(name: string): string | null } | Record<string, string | string[] | undefined>
}): boolean {
	if (!request) return false
	const cookies = request.cookies as any
	if (cookies) {
		if (typeof cookies.has === "function") return cookies.has(draftModeCookieName)
		if (typeof cookies === "object" && cookies[draftModeCookieName] !== undefined) return true
	}
	const headers = request.headers as any
	if (!headers) return false
	let cookieHeader: string | string[] | null | undefined =
		typeof headers.get === "function" ? headers.get("cookie") : headers.cookie
	if (Array.isArray(cookieHeader)) cookieHeader = cookieHeader.join(";")
	if (!cookieHeader) return false
	return cookieHeader.split(";").some((part) => part.split("=")[0].trim() === draftModeCookieName)
}
