import fs from "node:fs";
import { dirname } from "node:path";
import { Hookified } from "hookified";
import parse, { type HTMLReactParserOptions } from "html-react-parser";
import * as yaml from "js-yaml";
import type React from "react";
import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import remarkEmoji from "remark-emoji";
import remarkGfm from "remark-gfm";
import remarkGithubBlockquoteAlert from "remark-github-blockquote-alert";
import remarkMath from "remark-math";
import remarkMDX from "remark-mdx";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import remarkToc from "remark-toc";
import { type Processor, unified } from "unified";
import { WritrCache } from "./writr-cache.js";

export type {
	RenderOptions,
	WritrAIOptions,
	WritrAIPrompts,
	WritrApplyMetadataOptions,
	WritrApplyMetadataResult,
	WritrGetMetadataOptions,
	WritrGetSEOOptions,
	WritrMetadata,
	WritrMetadataKey,
	WritrOptions,
	WritrSEO,
	WritrTranslationOptions,
	WritrValidateResult,
} from "./types.js";
export { WritrHooks } from "./types.js";
export { WritrAI } from "./writr-ai.js";
export { WritrAICache } from "./writr-ai-cache.js";

import type {
	RenderOptions,
	WritrOptions,
	WritrValidateResult,
} from "./types.js";
import { WritrHooks } from "./types.js";
import { WritrAI } from "./writr-ai.js";

export class Writr extends Hookified {
	// biome-ignore lint/suspicious/noExplicitAny: plugin chaining changes generic type params
	public engine: Processor<any, any, any, any, any>;

	private readonly _options: WritrOptions = {
		renderOptions: {
			emoji: true,
			toc: true,
			slug: true,
			highlight: true,
			gfm: true,
			math: true,
			mdx: false,
			rawHtml: false,
			caching: true,
		},
	};

	private _content = "";

	private readonly _cache = new WritrCache();

	private _ai?: WritrAI;

	/**
	 * Initialize Writr. Accepts a string or options object.
	 * @param {string | WritrOptions} [arguments1] If you send in a string, it will be used as the markdown content. If you send in an object, it will be used as the options.
	 * @param {WritrOptions} [arguments2] This is if you send in the content in the first argument and also want to send in options.
	 *
	 * @example
	 * const writr = new Writr('Hello, world!', {caching: false});
	 */
	constructor(arguments1?: string | WritrOptions, arguments2?: WritrOptions) {
		const options =
			typeof arguments1 === "object"
				? arguments1
				: (arguments2 as WritrOptions | undefined);
		super({
			throwOnEmitError: options?.throwOnEmitError,
			throwOnHookError: options?.throwOnHookError,
			throwOnEmptyListeners: options?.throwOnEmptyListeners,
			eventLogger: options?.eventLogger,
		});
		if (typeof arguments1 === "string") {
			this._content = arguments1;
		} else if (arguments1) {
			this._options = this.mergeOptions(this._options, arguments1);
		}

		if (arguments2) {
			this._options = this.mergeOptions(this._options, arguments2);
		}

		this.engine = this.createProcessor(this._options.renderOptions ?? {});

		if (this._options.ai) {
			this._ai = new WritrAI(this, this._options.ai);
		}
	}

	/**
	 * Get the options.
	 * @type {WritrOptions}
	 */
	public get options(): WritrOptions {
		return this._options;
	}

	/**
	 * Get the WritrAI instance if AI options were provided.
	 * @type {WritrAI | undefined}
	 */
	public get ai(): WritrAI | undefined {
		return this._ai;
	}

	/**
	 * Get the Content. This is the markdown content and front matter if it exists.
	 * @type {WritrOptions}
	 */
	public get content(): string {
		return this._content;
	}

	/**
	 * Set the Content. This is the markdown content and front matter if it exists.
	 * @type {WritrOptions}
	 */
	public set content(value: string) {
		this._content = value;
	}

	/**
	 * Get the cache.
	 * @type {WritrCache}
	 */
	public get cache(): WritrCache {
		return this._cache;
	}

	/**
	 * Get the front matter raw content.
	 * @type {string} The front matter content including the delimiters.
	 */
	public get frontMatterRaw(): string {
		// Is there front matter content?
		if (!this._content.trimStart().startsWith("---")) {
			return "";
		}

		const match = /^\s*(---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$))/.exec(
			this._content,
		);
		if (match) {
			return match[1];
		}

		return "";
	}

	/**
	 * Get the body content without the front matter.
	 * @type {string} The markdown content without the front matter.
	 */
	public get body(): string {
		const frontMatter = this.frontMatterRaw;
		if (frontMatter === "") {
			return this._content;
		}

		return this._content
			.slice(this._content.indexOf(frontMatter) + frontMatter.length)
			.trim();
	}

	/**
	 * Get the markdown content. This is an alias for the body property.
	 * @type {string} The markdown content.
	 */
	public get markdown(): string {
		return this.body;
	}

	/**
	 * Get the front matter content as an object.
	 * @type {Record<string, any>} The front matter content as an object.
	 */
	// biome-ignore lint/suspicious/noExplicitAny: expected
	public get frontMatter(): Record<string, any> {
		const frontMatter = this.frontMatterRaw;
		const match = /^---\s*([\s\S]*?)\s*---\s*/.exec(frontMatter);
		if (match) {
			try {
				// biome-ignore lint/suspicious/noExplicitAny: expected
				return yaml.load(match[1].trim()) as Record<string, any>;
			} catch (error) {
				/* v8 ignore next -- @preserve */
				this.emit("error", error);
			}
		}

		return {};
	}

	/**
	 * Set the front matter content as an object.
	 * @type {Record<string, any>} The front matter content as an object.
	 */
	// biome-ignore lint/suspicious/noExplicitAny: expected
	public set frontMatter(data: Record<string, any>) {
		try {
			const frontMatter = this.frontMatterRaw;
			const yamlString = yaml.dump(data);
			const newFrontMatter = `---\n${yamlString}---\n`;
			this._content = this._content.replace(frontMatter, newFrontMatter);
		} catch (error) {
			/* v8 ignore next -- @preserve */
			this.emit("error", error);
		}
	}

	/**
	 * Get the front matter value for a key.
	 * @param {string} key The key to get the value for.
	 * @returns {T} The value for the key.
	 */
	public getFrontMatterValue<T>(key: string): T {
		return this.frontMatter[key] as T;
	}

	/**
	 * Render the markdown content to HTML.
	 * @param {RenderOptions} [options] The render options.
	 * @returns {Promise<string>} The rendered HTML content.
	 */
	public async render(options?: RenderOptions): Promise<string> {
		try {
			return await this.renderContent(options);
		} catch (error) {
			this.emit("error", error);
		}

		return "";
	}

	/**
	 * Render the markdown content, throwing on failure instead of returning the
	 * empty-string fallback. Internal callers that must distinguish a failed
	 * render from a successful empty one use this.
	 * @param {RenderOptions} [options] The render options.
	 * @returns {Promise<string>} The rendered HTML content.
	 */
	private async renderContent(options?: RenderOptions): Promise<string> {
		// The engine is built from these options *before* the hook runs, so they
		// are the ones that shape this render. A hook that rewrites
		// renderData.options cannot reach the engine, so keying the cache on the
		// post-hook object would file the output under options that never
		// produced it. `cacheOptions` is the pre-hook snapshot the key uses.
		const engineOptions = options
			? { ...this._options.renderOptions, ...options }
			: undefined;
		const cacheOptions = engineOptions ? { ...engineOptions } : undefined;
		const engine = engineOptions
			? this.createProcessor(engineOptions)
			: this.engine;

		const renderData = {
			content: this._content,
			body: this.body,
			options: engineOptions,
		};

		await this.hook(WritrHooks.beforeRender, renderData);

		// Snapshot the body once: the pipeline consumes exactly this string, and a
		// cached value must be a pure function of its key. The key covers the
		// source as well as the body, so a plugin that reads front matter (which
		// the body omits) cannot replay one document's output for another.
		const body = renderData.body;
		// A hook may opt a request out of caching through its public
		// `data.options`, so the decision is made from the post-hook options
		// while the identity keeps the pre-hook engine snapshot.
		const cacheEnabled = this.isCacheEnabled(renderData.options);
		const resultData = {
			result: "",
		};
		let cacheHit = false;
		if (cacheEnabled) {
			const cached = this._cache.get(body, cacheOptions, renderData.content);
			if (cached) {
				resultData.result = cached;
				cacheHit = true;
			}
		}

		if (!cacheHit) {
			const file = await engine.process(body);
			resultData.result = String(file);
		}

		// The hook runs on a cache hit too. The cache stores the hooked HTML,
		// so a later hit cannot return HTML the hook did not see.
		await this.hook(WritrHooks.afterRender, resultData);
		if (cacheEnabled && !cacheHit) {
			this._cache.set(
				body,
				resultData.result,
				cacheOptions,
				renderData.content,
			);
		}

		return resultData.result;
	}

	/**
	 * Render the markdown content to HTML synchronously.
	 * @param {RenderOptions} [options] The render options.
	 * @returns {string} The rendered HTML content.
	 */
	public renderSync(options?: RenderOptions): string {
		try {
			return this.renderContentSync(options);
		} catch (error) {
			this.emit("error", error);
		}

		return "";
	}

	/**
	 * Render the markdown content synchronously, throwing on failure instead of
	 * returning the empty-string fallback.
	 * @param {RenderOptions} [options] The render options.
	 * @returns {string} The rendered HTML content.
	 */
	private renderContentSync(options?: RenderOptions): string {
		// Same engine-truth snapshot as the async path: the processor is built
		// from these options before the hook, so they key the cached value.
		const engineOptions = options
			? { ...this._options.renderOptions, ...options }
			: undefined;
		const cacheOptions = engineOptions ? { ...engineOptions } : undefined;
		const engine = engineOptions
			? this.createProcessor(engineOptions)
			: this.engine;

		const renderData = {
			content: this._content,
			body: this.body,
			options: engineOptions,
		};

		this.hook(WritrHooks.beforeRender, renderData);

		const body = renderData.body;
		// Same split as the async path: the hook may opt the request out of
		// caching, but the identity keeps the pre-hook engine snapshot.
		const cacheEnabled = this.isCacheEnabled(renderData.options);
		const resultData = {
			result: "",
		};
		let cacheHit = false;
		/* v8 ignore next -- @preserve */
		if (cacheEnabled) {
			const cached = this._cache.get(body, cacheOptions, renderData.content);
			if (cached) {
				resultData.result = cached;
				cacheHit = true;
			}
		}

		if (!cacheHit) {
			const file = engine.processSync(body);
			resultData.result = String(file);
		}

		// Same rule as the async path: run the hook, then store its HTML.
		this.hook(WritrHooks.afterRender, resultData);
		if (cacheEnabled && !cacheHit) {
			this._cache.set(
				body,
				resultData.result,
				cacheOptions,
				renderData.content,
			);
		}

		return resultData.result;
	}

	/**
	 * Validate the markdown content by attempting to render it.
	 * @param {string} [content] The markdown content to validate. If not provided, uses the current content.
	 * @param {RenderOptions} [options] The render options.
	 * @returns {Promise<WritrValidateResult>} An object with a valid boolean and optional error.
	 */
	public async validate(
		content?: string,
		options?: RenderOptions,
	): Promise<WritrValidateResult> {
		const originalContent = this._content;
		try {
			if (content !== undefined) {
				this._content = content;
			}

			let { engine } = this;
			if (options) {
				options = {
					...this._options.renderOptions,
					...options,
					caching: false,
				};
				engine = this.createProcessor(options);
			}

			await engine.run(engine.parse(this.body));

			if (content !== undefined) {
				this._content = originalContent;
			}

			return { valid: true };
		} catch (error) {
			if (content !== undefined) {
				this._content = originalContent;
			}
			return { valid: false, error: error as Error };
		}
	}

	/**
	 * Validate the markdown content by attempting to render it synchronously.
	 * @param {string} [content] The markdown content to validate. If not provided, uses the current content.
	 * @param {RenderOptions} [options] The render options.
	 * @returns {WritrValidateResult} An object with a valid boolean and optional error.
	 */
	public validateSync(
		content?: string,
		options?: RenderOptions,
	): WritrValidateResult {
		const originalContent = this._content;
		try {
			if (content !== undefined) {
				this._content = content;
			}

			let { engine } = this;
			if (options) {
				options = {
					...this._options.renderOptions,
					...options,
					caching: false,
				};
				engine = this.createProcessor(options);
			}

			engine.runSync(engine.parse(this.body));

			if (content !== undefined) {
				this._content = originalContent;
			}

			return { valid: true };
		} catch (error) {
			this.emit("error", error);
			if (content !== undefined) {
				this._content = originalContent;
			}
			return { valid: false, error: error as Error };
		}
	}

	/**
	 * Render the markdown content and save it to a file. If the directory doesn't exist it will be created.
	 * @param {string} filePath The file path to save the rendered markdown content to.
	 * @param {RenderOptions} [options] the render options.
	 */
	public async renderToFile(
		filePath: string,
		options?: RenderOptions,
	): Promise<void> {
		try {
			const { writeFile, mkdir } = fs.promises;
			const directoryPath = dirname(filePath);
			// Render via the throwing core: a failed render must not be written.
			// A legitimately empty document still renders "" and is still written.
			const content = await this.renderContent(options);
			await mkdir(directoryPath, { recursive: true });
			const data = {
				filePath,
				content,
			};
			await this.hook(WritrHooks.renderToFile, data);
			await writeFile(data.filePath, data.content);
		} catch (error) {
			this.emit("error", error);
		}
	}

	/**
	 * Render the markdown content and save it to a file synchronously. If the directory doesn't exist it will be created.
	 * @param {string} filePath The file path to save the rendered markdown content to.
	 * @param {RenderOptions} [options] the render options.
	 */
	public renderToFileSync(filePath: string, options?: RenderOptions): void {
		try {
			const directoryPath = dirname(filePath);
			// Render via the throwing core: a failed render must not be written.
			const content = this.renderContentSync(options);
			fs.mkdirSync(directoryPath, { recursive: true });
			const data = {
				filePath,
				content,
			};

			this.hook(WritrHooks.renderToFile, data);

			fs.writeFileSync(data.filePath, data.content);
		} catch (error) {
			this.emit("error", error);
		}
	}

	/**
	 * Render the markdown content to React.
	 * @param {RenderOptions} [options] The render options.
	 * @param {HTMLReactParserOptions} [reactParseOptions] The HTML React parser options.
	 * @returns {Promise<string | React.JSX.Element | React.JSX.Element[]>} The rendered React content.
	 */
	public async renderReact(
		options?: RenderOptions,
		reactParseOptions?: HTMLReactParserOptions,
	): Promise<string | React.JSX.Element | React.JSX.Element[]> {
		try {
			const html = await this.render(options);

			return parse(html, reactParseOptions);
		} catch (error) {
			this.emit("error", error);
		}

		return "";
	}

	/**
	 * Render the markdown content to React synchronously.
	 * @param {RenderOptions} [options] The render options.
	 * @param {HTMLReactParserOptions} [reactParseOptions] The HTML React parser options.
	 * @returns {string | React.JSX.Element | React.JSX.Element[]} The rendered React content.
	 */
	public renderReactSync(
		options?: RenderOptions,
		reactParseOptions?: HTMLReactParserOptions,
	): string | React.JSX.Element | React.JSX.Element[] {
		try {
			const html = this.renderSync(options);
			return parse(html, reactParseOptions);
		} catch (error) {
			this.emit("error", error);
		}

		return "";
	}

	/**
	 * Load markdown content from a file.
	 * @param {string} filePath The file path to load the markdown content from.
	 * @returns {Promise<void>}
	 */
	public async loadFromFile(filePath: string): Promise<void> {
		try {
			const { readFile } = fs.promises;
			const data = {
				content: "",
			};
			data.content = await readFile(filePath, "utf8");

			await this.hook(WritrHooks.loadFromFile, data);
			this._content = data.content;
		} catch (error) {
			this.emit("error", error);
		}
	}

	/**
	 * Load markdown content from a file synchronously.
	 * @param {string} filePath The file path to load the markdown content from.
	 * @returns {void}
	 */
	public loadFromFileSync(filePath: string): void {
		try {
			const data = {
				content: "",
			};
			data.content = fs.readFileSync(filePath, "utf8");

			this.hook(WritrHooks.loadFromFile, data);
			this._content = data.content;
		} catch (error) {
			this.emit("error", error);
		}
	}

	/**
	 * Save the markdown content to a file. If the directory doesn't exist it will be created.
	 * @param {string} filePath The file path to save the markdown content to.
	 * @returns {Promise<void>}
	 */
	public async saveToFile(filePath: string): Promise<void> {
		try {
			const { writeFile, mkdir } = fs.promises;
			const directoryPath = dirname(filePath);
			await mkdir(directoryPath, { recursive: true });
			const data = {
				filePath,
				content: this._content,
			};
			await this.hook(WritrHooks.saveToFile, data);

			await writeFile(data.filePath, data.content);
		} catch (error) {
			this.emit("error", error);
		}
	}

	/**
	 * Save the markdown content to a file synchronously. If the directory doesn't exist it will be created.
	 * @param {string} filePath The file path to save the markdown content to.
	 * @returns {void}
	 */
	public saveToFileSync(filePath: string): void {
		try {
			const directoryPath = dirname(filePath);
			fs.mkdirSync(directoryPath, { recursive: true });
			const data = {
				filePath,
				content: this._content,
			};

			this.hook(WritrHooks.saveToFile, data);

			fs.writeFileSync(data.filePath, data.content);
		} catch (error) {
			this.emit("error", error);
		}
	}

	public mergeOptions(
		current: WritrOptions,
		options: WritrOptions,
	): WritrOptions {
		if (options.throwOnEmitError !== undefined) {
			this.throwOnEmitError = options.throwOnEmitError;
		}

		/* v8 ignore next -- @preserve */
		if (options.renderOptions) {
			current.renderOptions ??= {};

			this.mergeRenderOptions(current.renderOptions, options.renderOptions);
		}

		if (options.ai) {
			current.ai = options.ai;
		}

		return current;
	}

	private isCacheEnabled(options?: RenderOptions): boolean {
		if (options?.caching !== undefined) {
			return options.caching;
		}

		/* v8 ignore next -- @preserve */
		return this._options?.renderOptions?.caching ?? false;
	}

	private createProcessor(
		options: RenderOptions,
		// biome-ignore lint/suspicious/noExplicitAny: plugin chaining changes generic type params
	): Processor<any, any, any, any, any> {
		const processor = unified().use(remarkParse);

		if (options.gfm) {
			processor.use(remarkGfm);
			processor.use(remarkGithubBlockquoteAlert);
		}

		if (options.toc) {
			processor.use(remarkToc);
		}

		if (options.emoji) {
			processor.use(remarkEmoji);
		}

		if (options.mdx) {
			processor.use(remarkMDX);
		}

		if (options.math) {
			processor.use(remarkMath);
		}

		// biome-ignore lint/suspicious/noExplicitAny: remarkRehype handler types
		const rehypeOptions: Record<string, any> = {};

		if (options.rawHtml) {
			rehypeOptions.allowDangerousHtml = true;
		}

		if (options.mdx) {
			rehypeOptions.handlers = {
				mdxJsxFlowElement: mdxJsxHandler,
				mdxJsxTextElement: mdxJsxHandler,
			};
		}

		processor.use(remarkRehype, rehypeOptions);
		// Drop link and image schemes other than http, https, and mailto.
		// A URL with no scheme stays. This step is before the raw HTML stage,
		// so opted-in raw HTML keeps the URLs the author wrote.
		processor.use(sanitizeLinkAndImageUrls);

		if (options.rawHtml) {
			processor.use(rehypeRaw);
		}

		if (options.slug) {
			processor.use(rehypeSlug);
		}

		if (options.highlight) {
			processor.use(rehypeHighlight);
		}

		if (options.math) {
			processor.use(rehypeKatex);
		}

		processor.use(rehypeStringify);

		return processor;
	}

	private mergeRenderOptions(
		current: RenderOptions,
		options: RenderOptions,
	): RenderOptions {
		if (options.emoji !== undefined) {
			current.emoji = options.emoji;
		}

		if (options.toc !== undefined) {
			current.toc = options.toc;
		}

		if (options.slug !== undefined) {
			current.slug = options.slug;
		}

		if (options.highlight !== undefined) {
			current.highlight = options.highlight;
		}

		if (options.gfm !== undefined) {
			current.gfm = options.gfm;
		}

		if (options.math !== undefined) {
			current.math = options.math;
		}

		if (options.mdx !== undefined) {
			current.mdx = options.mdx;
		}

		if (options.rawHtml !== undefined) {
			current.rawHtml = options.rawHtml;
		}

		if (options.caching !== undefined) {
			current.caching = options.caching;
		}

		return current;
	}
}

const ALLOWED_URL_PROTOCOLS = new Set(["http", "https", "mailto"]);

type UrlNode = {
	type: string;
	tagName?: string;
	properties?: Record<string, unknown>;
	children?: UrlNode[];
};

// A scheme is the text before the first colon, unless that colon sits
// after /, ?, or #. Those URLs are relative and stay.
function isAllowedUrl(url: string): boolean {
	const colon = url.indexOf(":");
	if (colon < 0) {
		return true;
	}

	const slash = url.indexOf("/");
	const question = url.indexOf("?");
	const hash = url.indexOf("#");
	if (
		(slash !== -1 && colon > slash) ||
		(question !== -1 && colon > question) ||
		(hash !== -1 && colon > hash)
	) {
		return true;
	}

	return ALLOWED_URL_PROTOCOLS.has(url.slice(0, colon).toLowerCase());
}

function clearDisallowedUrl(
	properties: Record<string, unknown>,
	name: string,
): void {
	const value = properties[name];
	if (typeof value === "string" && !isAllowedUrl(value)) {
		properties[name] = "";
	}
}

function sanitizeUrlNode(node: UrlNode): void {
	if (node.type === "element" && node.tagName && node.properties) {
		const tag = node.tagName.toLowerCase();
		if (tag === "a") {
			clearDisallowedUrl(node.properties, "href");
		}

		if (tag === "img") {
			clearDisallowedUrl(node.properties, "src");
		}
	}

	if (node.children) {
		for (const child of node.children) {
			sanitizeUrlNode(child);
		}
	}
}

function sanitizeLinkAndImageUrls() {
	return (tree: UrlNode) => {
		sanitizeUrlNode(tree);
	};
}

// biome-ignore lint/suspicious/noExplicitAny: mdx AST node types are not exported
function mdxJsxHandler(state: any, node: any) {
	const properties: Record<string, string | boolean> = {};
	for (const attr of node.attributes) {
		if (attr.type === "mdxJsxAttribute") {
			if (attr.value === null) {
				properties[attr.name] = true;
			} else if (typeof attr.value === "string") {
				properties[attr.name] = attr.value;
			}
		}
	}

	return {
		type: "element",
		tagName: node.name ?? "div",
		properties,
		children: state.all(node),
	};
}
