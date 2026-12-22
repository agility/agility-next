# agility-next

Next.js support for Agility CMS.

This package makes it easy to get started with Agility CMS and Next.js.
Also includes support Nextjs Image using the AgilityImage component.

### Notes

The `agility` object that is passed around is the `api` object of the Fetch SDK.



## Supported versions

16.x supports **Next.js 16.0.10 and later** (every 16.x release from the first one with all the December 2025 React Server Components security fixes), with the React versions Next 16 accepts: React 19 (App Router and Pages Router) and React 18.2+ (Pages Router only; the App Router needs React 19). The package uses no API added in a Next 16 minor: data fetching passes `next: { revalidate, tags }` or `cache: "no-store"` to `fetch`, and nothing calls `cookies()`, `headers()`, `draftMode()`, `cacheLife`/`cacheTag` or `"use cache"`, so it works with or without `cacheComponents`.

| | Minimum | Notes |
| --- | --- | --- |
| `next` | 16.0.10 | The first 16.x with every December 2025 RSC fix (CVE-2025-66478, CVE-2025-55182, CVE-2025-55183, CVE-2025-55184, CVE-2025-67779). Keep Next on the newest 16.x patch. |
| `react` / `react-dom` | 18.2.0 (Pages Router), 19.0.0 (App Router) | `AgilityPic`'s preload uses `ReactDOM.preload()`, which needs React 19; on React 18 it's skipped and the `<img>` still gets `loading="eager"` and `fetchpriority="high"`. |
| `@agility/content-fetch` | 2.0.14, or 3.0.2-beta.0 | 2.x for Classic sites, 3.x for the new data model. See below. |

`AgilityImage` wraps `next/image` and is a client component: in the App Router, render it from a `"use client"` file. `AgilityPic`, `ContentZone` and `renderHTML` work in server components.

Every pull request builds a small Next app (`test/fixtures/next16`) against the packed package on Next 16.0.10 (React 19.2.0, and React 18.2.0 on the Pages Router), the latest 16.2 and the newest Next 16 with React 19, and checks the HTML it renders. Run it locally with `test/fixtures/next16/run.sh <next version> <react version>`.

## Which `@agility/content-fetch` to install

The major version of `@agility/content-fetch` must match the data model of your Agility instance.

```bash
# Classic sites
npm install @agility/nextjs @agility/content-fetch@^2

# Sites on the new data model (needed for personalization); @beta until 3.1.0 is released
npm install @agility/nextjs @agility/content-fetch@beta
```

Name the version when you install, so you don't get the other one.

- **3.x with a Classic instance:** the build fails. See below.
- **2.x with an instance on the new data model:** there is no error, but content has no personalization variants, so every visitor sees the default.

Moving to 3.x also changes field values from text to typed values (numbers, booleans and UTC dates), so check the Components that read them.

### A 409 fails the build

A site on 3.x that points at an instance that isn't on the new data model gets a 409 from the API. `getAgilityPageProps`, `getAgilityPaths` and `getDynamicPageURL` then throw `AgilityDataModelError`. So do reads made in `getCustomInitialProps` with the `agility` client it's given. `next build` fails when it makes one of these reads. The same error is thrown at request time (dev server, ISR and on-demand pages).

To fix it, upgrade the instance to the new data model. For a Classic instance, install 2.x: `npm install @agility/content-fetch@^2`.

The error has `status`, `url` and `serverMessage`, and is exported from `@agility/nextjs/node`. A client you create yourself with `@agility/content-fetch` isn't covered: set `throwOnError: true` on it.

## Images: `AgilityPic`

`AgilityPic` renders an Agility image field as a `<picture>` using the Agility image API (`?format=auto&w=…`, so browsers get AVIF or WebP). It has no client boundary, so it works in server components.

```tsx
import { AgilityPic } from "@agility/nextjs"

// A responsive image: the browser picks the file that fits the layout and the screen density.
<AgilityPic
	image={fields.image}
	sizes="(min-width: 1024px) 50vw, 100vw"
	className="h-auto w-full"
/>

// The LCP image (the hero): loaded first, with a matching preload.
<AgilityPic
	image={fields.heroImage}
	priority
	widths={[480, 768, 1080, 1440, 1920]}
	sizes="100vw"
	fallbackWidth={1080}
	className="h-auto w-full"
/>

// Art direction: a different crop or size per media query (as before 16.2).
<AgilityPic
	image={fields.image}
	fallbackWidth={800}
	sources={[
		{ media: "(min-width: 1280px)", width: 800 },
		{ media: "(min-width: 640px)", width: 640 },
		{ media: "(max-width: 639px)", width: 480 },
	]}
/>
```

| Prop | What it does |
| --- | --- |
| `image` | The image field. Only `url` is required; `width` and `height` (the original's size) cap every requested width and size the `<img>`. |
| `alt` | Alt text. Defaults to the image's label, then `""`. Pass `alt=""` for a decorative image. |
| `fallbackWidth` | The width of the `<img>`'s `src`, capped at the original's width. |
| `sizes` | How wide the image is drawn, e.g. `"(min-width: 1024px) 50vw, 100vw"`. Gives the `<img>` a width-descriptor `srcset` (default widths 320 to 2560, capped at the original's width). |
| `widths` | The widths offered in that `srcset`. With no `sizes`, `sizes` is `"100vw"`. |
| `sources` | `<source>` elements, one per media query, each sized with its `width` and/or `height`. A width-only source is capped at the original's width and gets the matching `height` attribute. |
| `priority` | For the LCP image: `loading="eager"`, `fetchpriority="high"`, and a `<link rel="preload" as="image">` when there are no `sources` (see below). Use it on one image per page. |
| `preload` | Set `false` to keep the `priority` hints without the preload. |
| `quality` | Image quality, 1 to 100, sent as `q`. Unset, the image API's default is used. |
| `intrinsicSize` | The `<img>` gets `width` and `height` (the `src`'s width at the original's aspect ratio) and each `<source>` the matching size, so the browser reserves the space and the page doesn't shift. On by default with `sizes`/`widths`; off by default otherwise, so pages built before 16.2 render exactly as they did. |
| `className` | The `<img>`'s class. |
| any `<img>` attribute | `decoding`, `fetchPriority`, `loading`, `width`, `height`, `style`, `id`, `data-*` and the rest pass through to the `<img>` and win over the defaults above. |

- **Preloading with `sources`.** A preload can't say "only if no earlier `<source>` matched", so a `priority` image with `sources` gets `fetchpriority="high"` and `loading="eager"` but no preload, which avoids fetching a file the browser then doesn't use. For an LCP image, use `sizes` (and `widths`) instead of `sources` unless you need a different crop per breakpoint. The preload uses React 19's `preload()` from `react-dom`, and the `<link>` lands in the document's `<head>`.
- **`width` and `height` (since 16.2).** Before turning `intrinsicSize` on for existing `sources`/`fallbackWidth` images, check that your CSS doesn't set an image's `width` without `height: auto` (Tailwind's preflight sets it), or the image is stretched to the `height` attribute.
- SVGs, and `.jfif` / `.jpe` files (the image API returns a 404 for them with any query), are rendered as-is: no image API query, no `sources`, no `srcset`.

## Structured data and AI search (GEO / AEO)

`@agility/nextjs/geo` turns a page's `seo` and `geo` properties from the Fetch API into Next.js metadata and one schema.org JSON-LD `<script>`. It needs [`@agility/geo`](https://github.com/agility/agility-geo) installed alongside this package:

```bash
npm install @agility/geo
```

```tsx
// app/[...slug]/page.tsx
import { AgilityJsonLd, generateAgilityMetadata, resolveAgilityAlternates } from "@agility/nextjs/geo"

const SITE = "https://www.example.com"
const LOCALES = ["en-us", "fr-ca"]
const DEFAULT_LOCALE = "en-us"

export async function generateMetadata({ params }) {
	const { page, sitemapNode, dynamicPageItem, languageCode } = await getAgilityPage({ params })
	// Each locale's flat sitemap, keyed by locale code (`agility` is the Fetch SDK's api object).
	const sitemaps = Object.fromEntries(
		await Promise.all(LOCALES.map(async (languageCode) => [languageCode, await agility.getSitemapFlat({ channelName: "website", languageCode })])),
	)
	return generateAgilityMetadata({
		page,
		item: dynamicPageItem,           // on a dynamic page
		url: `${SITE}${sitemapNode.path}`,
		title: sitemapNode.title,        // used when the page (or item) has no SEO title
		titleTemplate: "%s | Example",   // applied to that fallback only
		alternates: resolveAgilityAlternates({
			sitemaps,
			pageID: sitemapNode.pageID,
			contentID: sitemapNode.contentID,
			toUrl: (locale, path) => (locale === DEFAULT_LOCALE ? `${SITE}${path}` : `${SITE}/${locale}${path}`),
		}),
		defaultLocale: DEFAULT_LOCALE,   // also emitted as x-default
	})
}

export default async function Page({ params }) {
	const { page, sitemapNode, dynamicPageItem, languageCode } = await getAgilityPage({ params })
	const sitemap = await agility.getSitemapFlat({ channelName: "website", languageCode })
	return (
		<>
			<AgilityJsonLd
				page={page}
				item={dynamicPageItem}
				url={`${SITE}${sitemapNode.path}`}
				locale={languageCode}
				sitemap={sitemap}             // breadcrumb, and a dynamic item's name
			/>
			{/* … */}
		</>
	)
}
```

- `generateAgilityMetadata()` returns only what the page sets: `title` (an editor's SEO title is used as-is, without the template), `description` (falls back to `geo.summary`), `keywords`, the canonical URL (`seo.canonicalUrl`, otherwise `url` without its query string and fragment), `robots`, the share image (`seo.ogImage`) and `hreflang` alternates (from `alternates`, with `x-default` for `defaultLocale`). A site-relative canonical or share image (`/blog`, `/og.png`) is resolved against `url`. Merge it over your own defaults.
- `<AgilityJsonLd />` renders a WebPage typed by `geo.schemaType`, a BreadcrumbList when you pass a flat `sitemap` (on a dynamic page the sitemap also names the item's WebPage), and the editor's `geo.structuredData` merged in by `@id`, as one escaped `@graph`. It's rendered on the server, so crawlers that don't run JavaScript see it.
- `resolveAgilityAlternates()` finds each locale's URL for a page from each locale's flat sitemap, for the `alternates` option.
- **Dynamic pages:** pass the item (`dynamicPageItem`, with its own `seo` and `geo`). Its `geo.schemaType`, `seo.robots` and each `geo.ai` property are its own, else the dynamic page's (the dynamic page's values are the defaults for all its items). Its title (pass `title` and `sitemap`; the dynamic page's title is never used), canonical URL, share image, description, `geo.summary` and `geo.structuredData` are its own only: the dynamic page's describe the listing page, so they aren't applied to its items. An item with no summary is described by its `seo.metaDescription`. The rule is implemented once, in `@agility/geo`.

## Preview responses: `noindex`, `same-origin` referrer, `private`

A preview (draft mode) page shows unpublished content, and the link that opened it may carry a preview key. Send these headers on every preview response, so preview pages stay out of search engines, the page's URL isn't passed to other sites in the `Referer` header, and shared caches don't store them:

```
X-Robots-Tag: noindex, nofollow
Referrer-Policy: same-origin
Cache-Control: private, no-store
```

`@agility/nextjs/node` exports the helpers (they're also in `@agility/nextjs/previewHeaders`, which has no dependencies, for Edge middleware):

- `applyPreviewHeaders(response, options?)` sets the headers and returns the response. It takes a `Response` or `NextResponse`, or a Node `ServerResponse` (`res` in a Pages Router API route). On the preview entry route's redirect, pass `{ entryRedirect: true }`: that response sends `Referrer-Policy: no-referrer`. A redirect keeps the referrer of the page that opened the preview, and when that page is on your site with the key in its URL (the client-side `handlePreview` flow), `same-origin` would pass that URL on as the clean page's `Referer`.
- `isDraftModeRequest(request)` is `true` when the request carries Next's draft mode cookie (`__prerender_bypass`). It works in middleware, where `draftMode()` isn't available, and takes a `NextRequest`, `Request` or `NextApiRequest`. It doesn't validate the cookie, and anyone can send one, so never use it to decide access. A made-up cookie gets the live page with these headers; `Cache-Control: private, no-store` is what stops a CDN caching that `noindex` copy for everyone.
- `previewResponseHeaders` is the header map, and `draftModeCookieName` the cookie name.

Apply them in three places:

```ts
// proxy.ts (middleware): add the headers to whatever response the middleware ends with
import { NextResponse, type NextRequest } from "next/server"
import { applyPreviewHeaders, isDraftModeRequest } from "@agility/nextjs/previewHeaders"

export async function proxy(request: NextRequest) {
	const response = handle(request) ?? NextResponse.next() // your preview, exit, locale... handling
	return isDraftModeRequest(request) ? applyPreviewHeaders(response) : response
}

// app/api/preview/route.ts: after validatePreview succeeds and draft mode is enabled,
// redirect to the page's clean URL (no preview key in it)
return applyPreviewHeaders(NextResponse.redirect(url, 307), { entryRedirect: true })

// app/api/preview/exit/route.ts
return applyPreviewHeaders(NextResponse.redirect(url, 307))
```

Headers set in middleware win over the route handler's. So if your middleware also handles the request that carries the preview key (for example, by rewriting it to the preview route), pass `{ entryRedirect: true }` there too: `applyPreviewHeaders(NextResponse.rewrite(previewRouteUrl), { entryRedirect: true })`.

The middleware's `matcher` decides which requests get the headers: the starter's skips `/api`, `_next/static`, `_next/image` and `favicon.ico`, so its preview routes set the headers themselves, as above. Live (non-preview) responses are unchanged.

Why `same-origin` and not `no-referrer`: browsers don't send the preview page's URL to other sites in the `Referer` header, and requests to your own site keep their `Referer` and `Origin`. With `no-referrer`, browsers send `Origin: null` on same-origin `POST`s, so Server Actions and form handlers that check `Origin` fail in preview. A form on a preview page that posts to another origin still sends `Origin: null`. Your own pages, logs and scripts (analytics included) still see the preview URL, so never leave a preview key in it: redirect to the clean URL, as above.

## Releasing

Publishing runs in GitHub Actions (`.github/workflows/npm-publish.yml`) with npm Trusted Publishing, so no npm token is stored anywhere:

1. In a PR, bump `version` in `package.json` and move the `## [Unreleased]` notes in `CHANGELOG.md` under a new `## [<version>] - <date>` heading. Merge it.
2. Push a matching tag: `git tag v<version> && git push origin v<version>`.
3. The workflow checks the tag matches `package.json` and that `CHANGELOG.md` has a section for it, then builds, typechecks, tests, publishes to the `beta` dist-tag with provenance, and creates a GitHub pre-release with that section as its notes.
4. Once verified, promote it: `npm dist-tag add @agility/nextjs@<version> latest`.
5. Then mark its GitHub release as Latest: `gh workflow run sync-latest-release.yml` (or run **Sync GitHub latest release with npm** from the Actions tab). It reads npm `latest` and makes that version's GitHub release a full release marked **Latest**. It also runs hourly as a backstop; GitHub can delay scheduled runs, and it disables idle schedules after 60 days, which each publish run turns back on.
