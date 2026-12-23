import { asyncForEach } from "./utils";

import { AgilityGetStaticPropsContext, AgilitySitemapNode, IGetDynamicPageURLProps, ModuleWithInit } from "./types";

//Agility API stuff
import { agilityConfig } from "./config";
import { AgilityPageProps } from "./types";
import * as agilityRestAPI from "@agility/content-fetch";
import { Page } from "@agility/content-fetch";
import { ContentZone } from "@agility/content-fetch/dist/types/ContentZone";
import { previewResponseHeaders, draftModeCookieName, applyPreviewHeaders, isDraftModeRequest } from "./previewHeaders";
export type { ApplyPreviewHeadersOptions, PreviewHeadersTarget } from "./previewHeaders";

const securityKey = agilityConfig.securityKey;
const channelName = agilityConfig.channelName;

const isDevelopmentMode = process.env.NODE_ENV === "development";
let cacheDuration = agilityConfig.defaultCacheDuration

/**
 * Thrown when the Fetch API answers 409: `@agility/content-fetch` 3.x (the `/v3/` routes) was
 * used with an instance that isn't on the new data model. Without it the read looks like "not
 * found", and a site builds with no pages or default content.
 */
export class AgilityDataModelError extends Error {
	/** The HTTP status: 409. */
	status: number
	/** The request URL. */
	url: string
	/** The message the API sent. */
	serverMessage: string
	/** content-fetch's own `FetchApiError`. */
	cause: unknown

	constructor(serverMessage: string, url: string, cause?: unknown) {
		super(
			`AgilityCMS => The Fetch API answered 409 for ${url}. ${serverMessage ? `It said: "${serverMessage}" ` : ""}` +
			`@agility/content-fetch 3.x only works with an instance on the new data model. ` +
			`Upgrade the instance to the new data model, or, for a Classic instance, install 2.x: npm install @agility/content-fetch@^2`
		)
		//the build targets ES5, where a subclass of Error loses its prototype without this
		Object.setPrototypeOf(this, AgilityDataModelError.prototype)
		this.name = "AgilityDataModelError"
		this.status = 409
		this.url = url
		this.serverMessage = serverMessage
		this.cause = cause
	}
}

/**
 * Every Fetch API client this package uses is made here, including the one handed to
 * getCustomInitialProps, so a 409 throws whichever method asked.
 *
 * content-fetch 3.x returns `undefined` for a failed request unless `throwOnError` is set. Every
 * method sends its request through `makeRequest`, so that is wrapped: the request is made with
 * `throwOnError`, a 409 is thrown as an AgilityDataModelError, and any other failure returns
 * `undefined` as before. The client's own config is left as it was. content-fetch 2.x has no
 * `FetchApiError` (and no `/v3/` routes), so its client is returned untouched.
 */
const getApiClient = (config: Parameters<typeof agilityRestAPI.getApi>[0]) => {
	const client: any = agilityRestAPI.getApi(config)
	if (!(agilityRestAPI as any).FetchApiError) return client as ReturnType<typeof agilityRestAPI.getApi>

	const makeRequest = client.makeRequest
	client.makeRequest = async function (request: any) {
		const throwing = Object.create(this)
		throwing.config = { ...this.config, throwOnError: true }
		try {
			return await makeRequest.call(throwing, request)
		} catch (error: any) {
			if (error?.name !== "FetchApiError") throw error
			if (error.status === 409) {
				//content-fetch ends its message with "<url>. <the server's message>"
				const serverMessage = String(error.message).split(`${error.url}.`)[1] || ""
				throw new AgilityDataModelError(serverMessage.trim(), error.url, error)
			}
			//calling code asked this client to throw
			if (this.config.throwOnError) throw error
			return undefined
		}
	}
	return client as ReturnType<typeof agilityRestAPI.getApi>
}

/**
 * Concurrent reads of the same flat sitemap share one request.
 *
 * Every page render, path list and dynamic-URL lookup reads the whole flat sitemap. Before,
 * N concurrent requests each downloaded and parsed it, so a large sitemap (10 MB+) was held N
 * times at once. Now callers that arrive while a read is in flight wait for that read.
 *
 * Only in-flight reads are shared: the entry is removed as soon as the read settles, so the
 * next request reads again through the client's fetchConfig (cache tags and revalidate), and
 * revalidateTag(`agility-sitemap-flat-<locale>`) works as before. Nothing here outlives a read.
 *
 * The shared object is only read inside this module. Anything handed to calling code (the
 * returned sitemapNode, the sitemap passed to onSitemapRetrieved) is a copy, as before.
 */
const sitemapReads = new Map<string, Promise<any>>()

const getSitemapFlatShared = (agilityRestClient: any, languageCode: string): Promise<any> => {
	const config = agilityRestClient.config
	const key = JSON.stringify([config.guid, !!config.isPreview, config.baseUrl, channelName, languageCode, config.fetchConfig])
	let read = sitemapReads.get(key)
	if (!read) {
		read = agilityRestClient.getSitemapFlat({ channelName, languageCode })
		const forget = () => { if (sitemapReads.get(key) === read) sitemapReads.delete(key) }
		read.then(forget, forget)
		sitemapReads.set(key, read)
	}
	return read
}

const copy = <T,>(value: T): T => (value === null || value === undefined ? value : structuredClone(value))


const getAgilityPageProps = async ({
	params,
	preview,
	locale,
	defaultLocale,
	getModule,
	globalComponents,
	apiOptions,
}: AgilityGetStaticPropsContext): Promise<AgilityPageProps> => {
	//set default API Options
	const defaultAPIOptions = {
		onSitemapRetrieved: null,
		expandAllContentLinks: true,
		contentLinkDepth: 3,
	};

	apiOptions = { ...defaultAPIOptions, ...apiOptions };

	//use locale or defaultLocale if it's provided for languageCode
	let languageCode = (
		locale ||
		defaultLocale ||
		agilityConfig.locales[0]
	).toLowerCase();

	let path = "/";
	if (params) {
		//build path by iterating through slugs
		path = "";
		if (params.slug instanceof String) {
			//slug is a flat string...
			path = params.slug as string;
		} else {
			//slug is a string array (more likely)
			const slugAry: [string] = params.slug as [string];
			slugAry.map((slug: string) => {
				path += "/" + slug;
			});
		}
	}

	let isPreview: boolean = preview || isDevelopmentMode;
	let isDebugMode = agilityConfig.debug || isDevelopmentMode

	if (isDebugMode) {
		console.log(`AgilityCMS => getAgilityPageProps [${languageCode}] [${path}]`);
	}

	const agilityRestClient = getApiClient({
		guid: agilityConfig.guid,
		apiKey: isPreview
			? agilityConfig.previewAPIKey
			: agilityConfig.fetchAPIKey,
		isPreview,
		debug: agilityConfig.debug,
	});


	//set the cache options for this page
	if (cacheDuration > 0) {
		agilityRestClient.config.fetchConfig = {
			next: {
				tags: [`agility-sitemap-flat-${languageCode}`],
				revalidate: cacheDuration
			}
		}
	} else {
		agilityRestClient.config.fetchConfig = {
			cache: "no-store"
		}
	}


	//get the cached sitemap
	const sitemap = await getSitemapFlatShared(agilityRestClient, languageCode);


	let notFound = false;

	if (!sitemap) {
		//no sitemap!
		console.warn(`AgilityCMS => WARNING: No sitemap found for '${channelName}.'`);
		notFound = true;

	}

	if (apiOptions && apiOptions.onSitemapRetrieved) {
		//a copy: the callback may change it, and the sitemap object is shared with concurrent requests
		apiOptions.onSitemapRetrieved({ sitemap: copy(sitemap), isPreview, isDevelopmentMode });
	}

	let pageInSitemap: AgilitySitemapNode | null = null;
	let page: Page;
	let dynamicPageItem: any = null;

	if (sitemap) {
		if (path === "/") {
			//home page
			let firstPagePathInSitemap = Object.keys(sitemap)[0];
			pageInSitemap = copy(sitemap[firstPagePathInSitemap]);
		} else {
			//all other pages
			pageInSitemap = copy(sitemap[path]);
		}
	}


	if (pageInSitemap) {

		const pageID = pageInSitemap.pageID
		const contentLinkDepth = apiOptions.contentLinkDepth
		const expandAllContentLinks = apiOptions.expandAllContentLinks

		//set the cache options for this page
		if (cacheDuration > 0) {
			agilityRestClient.config.fetchConfig = {
				next: {
					tags: [`agility-page-${pageID}-${languageCode}`],
					revalidate: cacheDuration
				}
			}
		} else {
			agilityRestClient.config.fetchConfig = {
				cache: "no-store"
			}
		}

		//get the page
		page = await agilityRestClient.getPage({ pageID, languageCode, contentLinkDepth, expandAllContentLinks })



	} else {
		//Could not find page
		console.warn(`AgilityCMS => Page [${path}] not found in sitemap channel '${channelName}.' .`);
		notFound = true;
	}

	if (!page && pageInSitemap) {
		console.warn(`AgilityCMS => page [${path}] with id [${pageInSitemap.pageID}] was not able to be accessed.`);
		notFound = true;
	}

	//resolve data for other shared components
	const globalData: { [name: string]: any } = {};
	if (globalComponents) {
		const keys = Object.keys(globalComponents);
		for (let i = 0; i < keys.length; i++) {
			const key = keys[i];
			try {

				const fnc = globalComponents[key].getCustomInitialProps;
				if (fnc) {
					if (isDebugMode) {
						console.log(
							`AgilityCMS => Fetching global data for ${key}...`
						);
					}

					const retData = await fnc({
						agility: agilityRestClient,
						languageCode,
						channelName,
						page,
						sitemapNode: pageInSitemap,
						dynamicPageItem,
					});

					globalData[key] = retData;
				}
			} catch (error) {
				if (error instanceof AgilityDataModelError) throw error
				throw new Error(
					`AgilityCMS => Error calling global data function ${key}: ${error}`
				);
			}
		}
	}

	let pageTemplateName = null;

	if (!notFound) {
		//if there is a dynamic page content id on this page, grab it...
		if (pageInSitemap.contentID > 0) {
			dynamicPageItem = await agilityRestClient.getContentItem({
				contentID: pageInSitemap.contentID,
				languageCode: languageCode,
			});

		}

		//resolve the page template
		pageTemplateName = page.templateName.replace(/[^0-9a-zA-Z]/g, "");

		//resolve the modules per content zone
		await asyncForEach(Object.keys(page.zones), async (zoneName: string) => {
			let modules: ContentZone[] = [];

			//grab the modules for this content zone
			const modulesForThisContentZone = page.zones[zoneName];

			//only proceeed if we have a getModule function to execute
			if (!getModule) return

			//loop through the zone's modules
			await asyncForEach(
				modulesForThisContentZone,
				async (moduleItem: { module: string; item: any; customData: any }) => {
					//find the react component to use for the module
					const moduleComponent = getModule ? getModule(moduleItem.module) : null

					//an entry with no item is skipped by ContentZone, so there's no additional data to get for it
					if (moduleItem.item && moduleComponent && moduleComponent.getCustomInitialProps) {
						//resolve any additional data for the modules

						//we have some additional data in the module we'll need, execute that method now, so it can be included in SSG
						if (isDebugMode) {
							console.log(
								`AgilityCMS => Fetching additional data for ${moduleItem.module}...`
							);
						}

						try {
							const moduleData = await moduleComponent.getCustomInitialProps({
								page,
								item: moduleItem.item,
								agility: agilityRestClient,
								languageCode,
								channelName,
								sitemapNode: pageInSitemap,
								dynamicPageItem,
							});

							//if we have additional module data, then add it to the module props using 'customData'
							if (moduleData != null) {
								moduleItem.customData = moduleData;
							}
						} catch (error) {
							if (error instanceof AgilityDataModelError) throw error
							throw new Error(
								`AgilityCMS => Error getting custom data for module ${moduleItem.module}: ${error}`
							);
						}
					}

					modules.push({
						module: moduleItem.module,
						item: moduleItem.item,
						customData: moduleItem.customData || null,
					});
				}
			);

			//store as dictionary
			page.zones[zoneName] = modules;
		});
	}

	return {
		sitemapNode: pageInSitemap || null,
		page,
		dynamicPageItem,
		pageTemplateName,
		globalData,
		languageCode,
		channelName,
		isPreview,
		isDevelopmentMode,
		notFound,
	};
};

const getAgilityPaths = async ({
	preview,
	locales,
	defaultLocale,
}): Promise<string[]> => {
	//determine if we are in preview mode
	const isPreview = isDevelopmentMode || preview;

	if (!defaultLocale) defaultLocale = agilityConfig.locales[0];
	if (!locales) locales = agilityConfig.locales;

	// set up rest client
	const agilityRestClient = getApiClient({
		guid: agilityConfig.guid,
		apiKey: isPreview ? agilityConfig.previewAPIKey : agilityConfig.fetchAPIKey,
		isPreview,
		debug: agilityConfig.debug,
	});

	let paths: string[] = [];



	for (let i = 0; i < locales.length; i++) {
		const languageCode = locales[i].toLowerCase();


		//set the cache options for this page
		if (cacheDuration > 0) {
			agilityRestClient.config.fetchConfig = {
				next: {
					tags: [`agility-sitemap-flat-${languageCode}`],
					revalidate: cacheDuration
				}
			}
		} else {
			agilityRestClient.config.fetchConfig = {
				cache: "no-store"
			}
		}

		console.log("AgilityCMS => `getAgilityPaths` *** USING REST API ***");
		let sitemapFlat = await getSitemapFlatShared(agilityRestClient, languageCode);

		if (!sitemapFlat) {
			console.warn(
				`AgilityCMS => No Sitemap found for locale ${languageCode}.  Make sure your locales and environment variables are setup correctly.`
			);
			continue;
		}

		//returns an array of paths as a string (i.e.  ['/home', '/posts'] )
		const thesePaths = Object.keys(sitemapFlat).filter((path) => {
			const sitemapNode = sitemapFlat[path];
			return !sitemapNode.redirect && !sitemapNode.isFolder;
		});

		if (languageCode !== defaultLocale.toLowerCase()) {
			//prepend
			paths = paths.concat(thesePaths.map((path) => `/${languageCode}${path}`));
		} else {
			paths = paths.concat(thesePaths);
		}
	}

	return paths;
};

const validatePreview = async ({ agilityPreviewKey, slug }: any) => {
	//Validate the preview key
	if (!agilityPreviewKey) {
		return {
			error: true,
			message: `Missing agilitypreviewkey.`,
		};
	}

	//sanitize incoming key (replace spaces with '+')
	if (agilityPreviewKey.indexOf(` `) > -1) {
		agilityPreviewKey = agilityPreviewKey.split(` `).join(`+`);
	}

	//compare the preview key being used
	const correctPreviewKey = await generatePreviewKey();

	if (agilityPreviewKey !== correctPreviewKey) {
		return {
			error: true,
			message: `Invalid agilitypreviewkey.`,
			//message: `Invalid agilitypreviewkey. Incoming key is=${agilityPreviewKey} compared to=${correctPreviewKey}...`
		};
	}

	//return success
	return {
		error: false,
		message: null,
	};
};

const generatePreviewKey = async () => {
	//the string we want to encode
	const str = `-1_${securityKey}_Preview`;

	//build our byte array
	let data = [];
	for (var i = 0; i < str.length; ++i) {
		data.push(str.charCodeAt(i));
		data.push(0);
	}

	//convert byte array to buffer
	const strBuffer = Buffer.from(data);

	//encode it!
	const crypto = require("crypto");
	const previewKey = crypto
		.createHash("sha512")
		.update(strBuffer)
		.digest("base64");
	return previewKey;
};

const getDynamicPageURL = async ({ contentID, preview, slug, locale }: IGetDynamicPageURLProps) => {
	console.log(`Agility CMS => Retrieving Dynamic Page URL by ContentID...`);

	//determine if we are in preview mode
	const isPreview = preview || isDevelopmentMode;

	const defaultLocale = agilityConfig.locales[0];

	// Use locale param if provided, otherwise use default locale
	let languageCode = (!locale) ? defaultLocale : agilityConfig.locales.find(l => l.toLowerCase() === locale.toLowerCase());

	if (!languageCode) {
		console.warn(`AgilityCMS => Locale ${locale} not found in locales array.`);
		languageCode = defaultLocale;
	}

	//TODO: check to see if this slug starts with a language code, and IF SO we need to use that languageCode...


	const agilityRestClient = getApiClient({
		guid: agilityConfig.guid,
		apiKey: isPreview ? agilityConfig.previewAPIKey : agilityConfig.fetchAPIKey,
		isPreview,
		debug: agilityConfig.debug,
	});


	//set the cache options for this page
	if (cacheDuration > 0) {
		agilityRestClient.config.fetchConfig = {
			next: {
				tags: [`agility-sitemap-flat-${languageCode}`],
				revalidate: cacheDuration
			}
		}
	} else {
		agilityRestClient.config.fetchConfig = {
			cache: "no-store"
		}
	}

	const sitemapFlat = await getSitemapFlatShared(agilityRestClient, languageCode);

	const dynamicPaths = Object.keys(sitemapFlat).filter((s) => {
		if (sitemapFlat[s].contentID == contentID) {
			return s;
		}
	});

	if (dynamicPaths.length > 0) {
		return dynamicPaths[0]; //return the first one found
	} else {
		return null; //no dynamic path
	}
};

export {
	getAgilityPageProps,
	getAgilityPaths,
	validatePreview,
	generatePreviewKey,
	getDynamicPageURL,
	previewResponseHeaders,
	draftModeCookieName,
	applyPreviewHeaders,
	isDraftModeRequest
}
