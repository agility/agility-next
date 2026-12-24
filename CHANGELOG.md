# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package uses
[Semantic Versioning](https://semver.org/).

Each version's section becomes its GitHub release notes: the publish workflow fails
if the tagged version has no section here.

## [Unreleased]

## [16.4.0-beta.2] - 2026-12-24

### Fixed
- `ContentZone` skips a zone entry that has no item (`item` is `null` or missing) and renders the rest of the
  zone. Before, one such entry threw and took down the whole page. The Fetch API can return one briefly after a
  component is unpublished. In development, a console warning names the zone and the component.
  `getAgilityPageProps` no longer calls `getCustomInitialProps` for these entries. Entries with an item are
  unchanged.

## [16.4.0-beta.1] - 2026-12-22

### Changed
- With `@agility/content-fetch` 3.x, a 409 from the Fetch API now throws `AgilityDataModelError`. The API
  answers 409 when the instance isn't on the new data model. Before, the build succeeded with no pages or
  default content and only a logged error. To fix it, upgrade the instance, or install
  `@agility/content-fetch` 2.x for a Classic instance. Nothing changes with 2.x, or for 404s and other errors.

## [16.4.0-beta.0] - 2026-12-22

### Changed
- The `@agility/content-fetch` peer dependency is now `^2.0.14 || ^3.0.2-beta.0`. Classic sites stay on 2.x;
  sites on the new data model install 3.x. See "Which `@agility/content-fetch` to install" in the README.

## [16.3.0] - 2026-12-09

### Added
- Preview response headers. `applyPreviewHeaders(response)` sets `X-Robots-Tag: noindex, nofollow`,
  `Referrer-Policy: same-origin` and `Cache-Control: private, no-store` on a `Response`,
  `NextResponse` or Node `ServerResponse`, so preview (draft mode) pages stay out of search engines
  and shared caches, and their URL isn't sent to other sites in the `Referer` header.
  `isDraftModeRequest(request)` tells middleware whether a request carries Next's draft mode cookie,
  since `draftMode()` isn't available there; it doesn't validate the cookie, so it's not for access
  decisions. `previewResponseHeaders` and `draftModeCookieName` are exported too. All four are in
  `@agility/nextjs/node`, and in `@agility/nextjs/previewHeaders`, which has no dependencies, for
  Edge middleware. Nothing changes until a site calls them; see the README for the preview entry
  route, the exit route and middleware. On the preview entry route's redirect, pass
  `{ entryRedirect: true }`: it sends `Referrer-Policy: no-referrer`, so when the page that opened the
  preview is on the site with the key in its URL (client-side `handlePreview`), that URL isn't passed
  on as the clean page's Referer.

No other changes since 16.2.2. Released after testing 16.3.0-beta.1 and 16.3.0-beta.2 on dev with the Next.js starter.

## [16.3.0-beta.2] - 2026-12-09

### Added
- Preview response headers. `applyPreviewHeaders(response)` sets `X-Robots-Tag: noindex, nofollow`,
  `Referrer-Policy: same-origin` and `Cache-Control: private, no-store` on a `Response`,
  `NextResponse` or Node `ServerResponse`, so preview (draft mode) pages stay out of search engines
  and shared caches, and their URL isn't sent to other sites in the `Referer` header.
  `isDraftModeRequest(request)` tells middleware whether a request carries Next's draft mode cookie,
  since `draftMode()` isn't available there; it doesn't validate the cookie, so it's not for access
  decisions. `previewResponseHeaders` and `draftModeCookieName` are exported too. All four are in
  `@agility/nextjs/node`, and in `@agility/nextjs/previewHeaders`, which has no dependencies, for
  Edge middleware. Nothing changes until a site calls them; see the README for the preview entry
  route, the exit route and middleware. On the preview entry route's redirect, pass
  `{ entryRedirect: true }`: it sends `Referrer-Policy: no-referrer`, so when the page that opened the
  preview is on the site with the key in its URL (client-side `handlePreview`), that URL isn't passed
  on as the clean page's Referer.

### Changed (since 16.3.0-beta.1)
- `Referrer-Policy` is `same-origin`, not `no-referrer`. Browsers still don't send the preview URL to
  other sites, and same-origin requests keep their `Origin`: with `no-referrer`, browsers sent
  `Origin: null` on same-origin POSTs, which Server Actions and Origin checks reject. The entry
  redirect now sends `same-origin` too unless the site passes the new `{ entryRedirect: true }`:
  sites on 16.3.0-beta.1 should add it to their preview entry route.

## [16.3.0-beta.1] - 2026-12-09

### Added
- Preview response headers. `applyPreviewHeaders(response)` sets `X-Robots-Tag: noindex, nofollow`,
  `Referrer-Policy: no-referrer` and `Cache-Control: private, no-store` on a `Response`,
  `NextResponse` or Node `ServerResponse`, so preview (draft mode) pages stay out of search engines
  and shared caches, and their URL isn't sent to other sites in the `Referer` header.
  `isDraftModeRequest(request)` tells middleware whether a request carries Next's draft mode cookie,
  since `draftMode()` isn't available there; it doesn't validate the cookie, so it's not for access
  decisions. `previewResponseHeaders` and `draftModeCookieName` are exported too. All four are in
  `@agility/nextjs/node`, and in `@agility/nextjs/previewHeaders`, which has no dependencies, for
  Edge middleware. Nothing changes until a site calls them; see the README for the preview entry
  route, the exit route and middleware.

## [16.2.2] - 2026-12-02

### Fixed
- Concurrent requests no longer each download the whole flat sitemap. `getAgilityPageProps`,
  `getAgilityPaths` and `getDynamicPageURL` read the full sitemap on every call, so N requests
  arriving together downloaded and parsed it N times and held N copies in memory: on a large
  site (a 13.5 MB sitemap) that ran servers out of memory under load. Requests that arrive while
  a read is in flight now share it.
  - Only in-flight reads are shared. Nothing is kept once a read settles, so the next request
    reads again through the same fetch cache options (`agility-sitemap-flat-<locale>` tag and
    `AGILITY_FETCH_CACHE_DURATION`), and `revalidateTag` works as before.
  - Live and preview, each locale and each instance are separate reads.
  - Results are unchanged: the returned `sitemapNode` and the sitemap passed to
    `onSitemapRetrieved` are each caller's own copy, as before.

## [16.2.1] - 2026-11-20

### Fixed
- `AgilityPic` on an image URL that already has a query string (`photo.jpg?v=2`): the image API
  parameters are added with `&`, so the URL no longer has a second `?`, which lost the format and width.
  On a URL with a `#fragment`, they now go before the `#`. Before, they went after it, and the browser
  never sent them.
- `AgilityPic` `quality` on an image with no width (no `fallbackWidth`, `widths`/`sizes` or sized
  `sources`) is now sent to the image API (`?format=auto&q=…`). It was dropped. An unsized `<source>`
  gets the same. Without `quality`, both stay the bare URL, as before. GIFs are left alone here, so an
  animation isn't returned as a still frame.
- `AgilityPic` on React 18 (Pages Router) no longer logs "React does not recognize the `fetchPriority`
  prop" in development. The attribute is still written, in lower case.
- `AgilityPic` with `priority` and an empty `fetchPriority=""`: the `<img>` gets `fetchpriority="high"`,
  as its preload does. Before, it got no hint.

## [16.2.0] - 2026-11-16

`AgilityPic` can now win the Largest Contentful Paint: it prioritizes and preloads the LCP image,
lets the browser pick the right width, and reserves the image's space. Existing `sources`,
`fallbackWidth`, `priority`, `alt` and `className` usage renders 16.1.0's HTML, plus `fetchpriority="high"`
(and a preload) on a `priority` image. The only values that differ are the fallback width cap under
*Changed* and the fixes under *Fixed*.

### Added
- `AgilityPic` `sizes` and `widths`: a width-descriptor `srcset` on the `<img>` (`…?format=auto&w=640 640w, …`),
  so the browser picks the file for the drawn size and the screen density. Widths above the original's
  width are capped to it (the image API upscales). `sizes` alone uses a default set of widths (exported as `AGILITY_PIC_DEFAULT_WIDTHS`).
- `AgilityPic` `priority` now also emits `fetchpriority="high"`, and a `<link rel="preload" as="image">`
  (React 19 `preload()`) that matches the `<img>`'s `src`, `srcset` and `sizes`. No preload is emitted
  when `sources` are given, because it can't follow `<source>` media matching. `preload={false}` turns it off.
- `AgilityPic` passes standard `<img>` attributes through (`decoding`, `fetchPriority`, `loading`, `width`,
  `height`, `style`, `id`, `data-*`, …); they win over the component's defaults.
- `AgilityPic` `quality`: sent to the image API as `q`.
- `AgilityPic` `intrinsicSize`: `width` and `height` on the `<img>` (the `src`'s width at the original's
  aspect ratio) and the matching size on each `<source>`, so the browser reserves the space (no layout
  shift). On by default with `sizes`/`widths`, off by default otherwise so existing pages are unchanged.
- Tests for `AgilityPic`'s HTML (`test/agilitypic.test.mjs`), including 16.1.0's exact output for its
  prop shapes.

### Changed
- `react` and `react-dom` are declared as `^18.2.0 || ^19.0.0`, matching what Next 16 accepts. The `next`
  peer dependency stays `^16.0.10`, the first 16.x with all the December 2025 RSC security fixes; nothing
  in the package depends on a later Next 16 minor. The new `next-compat` workflow builds a fixture app on
  every pull request on Next 16.0.10 with React 19.2.0 and with React 18.2.0 (Pages Router), on the latest
  Next 16.2, and on the newest Next 16 with React 19.
- On React 18, `AgilityPic` writes `fetchpriority` in lower case (React 18 doesn't know the camelCase
  prop) and skips the preload (`ReactDOM.preload()` is React 19).
- `AgilityPic`'s `fallbackWidth` is capped at the original's width, as the `sources` already were
  (the image API upscales, so a larger width only added bytes).
- `AgilityPic`'s `image` prop accepts any object with a `url` (`label`, `width` and `height` optional,
  `label` may be `null`); an `ImageField` still fits.

### Fixed
- `AgilityPic` no longer sends SVGs through the image API (`format=auto` rasterized them), and skips
  `sources` for them. `.jfif` and `.jpe` files, which the image API returns a 404 for, are skipped the same way.
- `AgilityPic`'s `<img>` always has an `alt`: the `alt` prop, then the label, then `""`. An explicit
  `alt=""` (decorative) is kept instead of falling back to the label.
- `AgilityPic` renders nothing, instead of throwing, when `image` or its `url` is missing.
- Spaces and commas in an image's file name are encoded in `srcset` candidates; they split the candidate
  and the browser requested a broken URL.

## [16.1.0] - 2026-11-09

### Added
- `@agility/nextjs/geo`, a new entry point for structured data and AI search (GEO / AEO). It
  needs `@agility/geo` (an optional peer dependency, `>=0.1.0 <1`) installed alongside; the rest
  of the package doesn't.
  - `generateAgilityMetadata()` turns a page's `seo` and `geo` properties into Next.js metadata:
    title (an editor's SEO title as-is, otherwise a fallback through `titleTemplate`),
    description (falling back to `geo.summary`), keywords, canonical URL, robots, share image and
    `hreflang` alternates with `x-default`. A site-relative canonical URL or share image is
    resolved against the page's URL, and the fallback canonical drops the query string and
    fragment.
  - `<AgilityJsonLd />` (and `buildAgilityJsonLdString()`) renders one escaped schema.org
    `@graph` script, built by `@agility/geo`: a WebPage typed by `geo.schemaType`, a
    BreadcrumbList from a flat sitemap, and the editor's `geo.structuredData`. It takes a CSP
    `nonce`, site settings and a `transform` hook.
  - `resolveAgilityAlternates()` finds each locale's URL for a page, or a dynamic page's item,
    from each locale's flat sitemap.
  - Dynamic pages: pass the item. Its `geo.schemaType`, `seo.robots` and `geo.ai` properties fall
    back to the dynamic page's; its title, canonical URL, share image, description, summary and
    structured data are its own only, so the dynamic page's (which describe the listing) are never
    applied to its items.

### Changed
- Releases are published from CI (npm Trusted Publishing, with provenance) when a
  `v<version>` tag is pushed, always under the `beta` dist-tag. Each release also
  gets a GitHub release whose notes come from this file.
- `package-lock.json` is regenerated so `npm ci` installs, and `yarn.lock` is removed:
  the repo builds and publishes with npm.
- The `@agility/content-fetch` peer dependency is now `^2.0.14`, the first release with the
  `geo` types on `Page` and `ContentItem` that `@agility/nextjs/geo` reads.

## [16.0.8] - 2025-12-19

### Changed
- Requires `next` ^16.0.10 and `@agility/content-fetch` ^2.0.11.
