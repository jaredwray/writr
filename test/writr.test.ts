import fs from "node:fs";
import { describe, expect, it, test } from "vitest";
import { Writr, WritrHooks, type WritrValidateResult } from "../src/writr.js";
import {
	blogPostWithMarkdown,
	markdownWithBadFrontMatter,
	markdownWithFrontMatter,
	markdownWithFrontMatterAndAdditional,
	markdownWithFrontMatterInOtherPlaces,
	productPageWithMarkdown,
	projectDocumentationWithMarkdown,
} from "./content-fixtures.js";

describe("writr", () => {
	it("should be able to initialize", () => {
		const writr = new Writr();
		expect(writr).toBeDefined();
	});

	it("should be able to set options", () => {
		const options = {
			throwOnEmitError: true,
			renderOptions: {
				toc: false,
				slug: false,
				highlight: false,
				mdx: false,
				gfm: false,
				math: false,
				emoji: false,
				caching: false,
			},
		};
		const writr = new Writr(options);
		expect(writr.options).toBeDefined();
		expect(writr.throwOnEmitError).toEqual(true);
		expect(writr.options.renderOptions).toBeInstanceOf(Object);
		expect(writr.options.renderOptions?.emoji).toEqual(false);
		expect(writr.options.renderOptions?.gfm).toEqual(false);
		expect(writr.options.renderOptions?.mdx).toEqual(false);
		expect(writr.options.renderOptions?.highlight).toEqual(false);
		expect(writr.options.renderOptions?.math).toEqual(false);
		expect(writr.options.renderOptions?.slug).toEqual(false);
		expect(writr.options.renderOptions?.toc).toEqual(false);
		expect(writr.options.renderOptions?.caching).toEqual(false);
	});

	it("should be able to set markdown", () => {
		const writr = new Writr("# Hello World");
		expect(writr.markdown).toEqual("# Hello World");
		expect(writr.renderSync()).toEqual('<h1 id="hello-world">Hello World</h1>');
		writr.content = "# Hello World\n\nThis is a test.";
		expect(writr.markdown).toEqual("# Hello World\n\nThis is a test.");
		expect(writr.renderSync()).toEqual(
			'<h1 id="hello-world">Hello World</h1>\n<p>This is a test.</p>',
		);
	});
	it("should be able to set options on emoji", () => {
		const options = {
			renderOptions: {
				emoji: true,
			},
		};
		const writr = new Writr(options);
		expect(writr.options.renderOptions?.emoji).toEqual(true);
	});
	it("should be able to set options on toc", () => {
		const options = {
			renderOptions: {
				toc: true,
			},
		};
		const writr = new Writr(options);
		expect(writr.options.renderOptions?.toc).toEqual(true);
	});
	it("should render a simple markdown example", async () => {
		const writr = new Writr("# Hello World");
		const result = await writr.render();
		expect(result).toEqual('<h1 id="hello-world">Hello World</h1>');
	});
	it("should render a simple markdown example via constructor with render options", async () => {
		const writr = new Writr("# Hello World");
		const result = await writr.render({
			emoji: false,
		});
		expect(result).toEqual('<h1 id="hello-world">Hello World</h1>');
	});

	it("should renderSync a simple markdown example", async () => {
		const writr = new Writr("# Hello World");
		const result = writr.renderSync();
		expect(result).toEqual('<h1 id="hello-world">Hello World</h1>');
	});
	it("should renderSync a simple markdown example via constructor", async () => {
		const writr = new Writr();
		writr.content = "# Hello World";
		const result = writr.renderSync({
			emoji: false,
		});
		expect(result).toEqual('<h1 id="hello-world">Hello World</h1>');
	});
	it("should render a simple markdown example with options - slug", async () => {
		const writr = new Writr("# Hello World", {
			renderOptions: {
				slug: false,
			},
		});
		const result = await writr.render();
		expect(result).toEqual("<h1>Hello World</h1>");
	});
	it("should renderSync a simple markdown example with options - emoji", async () => {
		const writr = new Writr("# Hello World :dog:");
		const options = {
			emoji: false,
		};
		const result = writr.renderSync(options);
		expect(result).toEqual('<h1 id="hello-world-dog">Hello World :dog:</h1>');
	});
	it("should render a simple markdown example with options - emoji", async () => {
		const writr = new Writr("# Hello World :dog:");
		const options = {
			emoji: false,
		};
		const result = await writr.render(options);
		expect(result).toEqual('<h1 id="hello-world-dog">Hello World :dog:</h1>');
	});
	it("should render a simple markdown example with options - gfm", async () => {
		const writr = new Writr("# Hello World :dog:");
		const options = {
			gfm: false,
		};
		const result = await writr.render(options);
		expect(result).toEqual('<h1 id="hello-world-">Hello World 🐶</h1>');
	});
	it("should render GitHub blockquote alerts when gfm is enabled", async () => {
		const writr = new Writr(
			"> [!NOTE]\n> This is a note alert with useful information.",
		);
		const result = await writr.render({ gfm: true });
		expect(result).toContain("NOTE");
		expect(result).toContain("This is a note alert with useful information.");
	});
	it("should render lists inside blockquotes correctly", async () => {
		const md =
			"> 🚧 At this time Hyphen Deploy supports containerized applications running on:\n>\n> - 🚧 Amazon Elastic Container Service (ECS)\n> - 🚧 Azure Container Apps\n> - 🚧 Google Cloudrun";
		const writr = new Writr(md);
		const result = await writr.render();
		expect(result).toContain("<blockquote>");
		expect(result).toContain("<ul>");
		expect(result).toContain(
			"<li>🚧 Amazon Elastic Container Service (ECS)</li>",
		);
		expect(result).toContain("<li>🚧 Azure Container Apps</li>");
		expect(result).toContain("<li>🚧 Google Cloudrun</li>");
	});
	it("should render lists inside blockquotes without blank separator line", async () => {
		const md = "> Text:\n> - item1\n> - item2\n> - item3";
		const writr = new Writr(md);
		const result = await writr.render();
		expect(result).toContain("<blockquote>");
		expect(result).toContain("<ul>");
		expect(result).toContain("<li>item1</li>");
		expect(result).toContain("<li>item2</li>");
		expect(result).toContain("<li>item3</li>");
	});
	it("should render lists inside blockquotes with renderSync", () => {
		const md = "> Text:\n>\n> - item1\n> - item2";
		const writr = new Writr(md);
		const result = writr.renderSync();
		expect(result).toContain("<blockquote>");
		expect(result).toContain("<ul>");
		expect(result).toContain("<li>item1</li>");
		expect(result).toContain("<li>item2</li>");
	});
	it("should not render GitHub blockquote alerts when gfm is disabled", async () => {
		const writr = new Writr(
			"> [!NOTE]\n> This is a note alert with useful information.",
		);
		const result = await writr.render({ gfm: false });
		expect(result).not.toContain('class="markdown-alert');
		expect(result).toContain("[!NOTE]");
	});

	it("should render from cache a simple markdown example with options - gfm", async () => {
		const writr = new Writr("# Hello World :dog:");
		const options = {
			gfm: false,
		};
		const result = await writr.render(options);
		expect(result).toEqual('<h1 id="hello-world-">Hello World 🐶</h1>');
		const result2 = await writr.render(options);
		expect(result2).toEqual('<h1 id="hello-world-">Hello World 🐶</h1>');
	});

	it("should render with mdx as true", async () => {
		const writr = new Writr("# Hello World :dog:");
		const options = {
			mdx: true,
		};
		const result = await writr.render(options);
		expect(result).toEqual('<h1 id="hello-world-">Hello World 🐶</h1>');
		const result2 = await writr.render(options);
		expect(result2).toEqual('<h1 id="hello-world-">Hello World 🐶</h1>');
	});

	it("should render a simple markdown example with options - toc", async () => {
		const writr = new Writr();
		const options = {
			toc: false,
		};
		const markdownString = `# Pluto\n\nPluto is a dwarf planet in the Kuiper belt.\n\n## Contents\n\n## History
		\n\n### Discovery\n\nIn the 1840s, Urbain Le Verrier used Newtonian mechanics to predict the\nposition of…`;
		writr.content = markdownString;
		const resultToc = await writr.render();
		expect(resultToc).contains('<li><a href="#discovery">Discovery</a></li>');
		const result = await writr.render(options);
		expect(result).not.contain('<li><a href="#discovery">Discovery</a></li>');
	});
	it("should render a simple markdown example with options - code highlight", async () => {
		const writr = new Writr();
		const options = {
			highlight: false,
		};

		const markdownString =
			'# Code Example\n\nThis is an inline code example: `const x = 10;`\n\nAnd here is a multi-line code block:\n\n```javascript\nconst greet = () => {\n  console.log("Hello, world!");\n};\ngreet();\n```';
		writr.content = markdownString;
		const resultFull = await writr.render();
		expect(resultFull).contains(
			'<pre><code class="hljs language-javascript"><span class="hljs-keyword">const</span>',
		);
		const result = await writr.render(options);
		expect(result).contain(
			'<pre><code class="language-javascript">const greet = () => {',
		);
	});
	it("should throw an error on bad plugin or parsing", async () => {
		const writr = new Writr("# Hello World");
		const customPlugin = () => {
			throw new Error("Custom Plugin Error: Required configuration missing.");
		};

		writr.engine.use(customPlugin);
		try {
			await writr.render();
		} catch (error) {
			expect((error as Error).message).toEqual(
				"Custom Plugin Error: Required configuration missing.",
			);
		}
	});
	it("should throw an error on bad plugin or parsing on renderSync", () => {
		const writr = new Writr("# Hello World");
		const customPlugin = () => {
			throw new Error("Custom Plugin Error: Required configuration missing.");
		};

		writr.engine.use(customPlugin);
		try {
			writr.renderSync();
		} catch (error) {
			expect((error as Error).message).toEqual(
				"Custom Plugin Error: Required configuration missing.",
			);
		}
	});
	it("should be able to do math", async () => {
		const writr = new Writr();
		writr.content = "$$\n\\frac{1}{2}\n$$";
		const result = await writr.render();
		expect(result).toContain(
			'<span class="katex-display"><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"',
		);
	});
	it("should be able to render react components", async () => {
		const writr = new Writr();
		const markdownString = "## Hello World\n\n";
		writr.content = markdownString;
		const result = (await writr.renderReact()) as React.JSX.Element;
		expect(result.type).toEqual("h2");
	});
	it("should be able to render react components sync", async () => {
		const writr = new Writr();
		const markdownString = "## Hello World\n\n";
		writr.content = markdownString;
		const result = writr.renderReactSync() as React.JSX.Element;
		expect(result.type).toEqual("h2");
	});

	it("should be able to get/set cache", async () => {
		const writr = new Writr();
		writr.cache.set("# Hello World", "<h1>Hello World</h1>");
		expect(writr.cache.get("# Hello World")).toEqual("<h1>Hello World</h1>");
	});

	it("should return a valid cached result", async () => {
		const content = "# Hello World";
		const writr = new Writr(content, { renderOptions: { caching: true } }); // By defualt cache is enabled
		const result = await writr.render();
		expect(result).toEqual('<h1 id="hello-world">Hello World</h1>');
		const hashKey = writr.cache.hash(content);
		expect(writr.cache.store.get(hashKey)).toEqual(result);
	});

	it("should drop link and image schemes other than http, https, and mailto", async () => {
		const markdown = [
			"[js](javascript:alert(1))",
			"[JS](JavaScript:alert(1))",
			"[data](data:text/html,hi)",
			"![img](data:text/html,hi)",
			"[ok](https://example.com/a)",
			"[mail](mailto:a@b.c)",
			"[rel](/docs:page)",
			"[query](page?x=1:2)",
			"[hash](#a:b)",
			"[file](readme.md)",
			"[ref][id]",
			"",
			"[id]: javascript:alert(2)",
		].join("\n");
		const html = await new Writr(markdown).render();

		expect(html).not.toContain("javascript:");
		expect(html).not.toContain("data:");
		expect(html).toContain('href=""');
		expect(html).toContain('src=""');
		expect(html).toContain('href="https://example.com/a"');
		expect(html).toContain('href="mailto:a@b.c"');
		expect(html).toContain('href="/docs:page"');
		expect(html).toContain('href="page?x=1:2"');
		expect(html).toContain('href="#a:b"');
		expect(html).toContain('href="readme.md"');
	});

	it("should apply afterRender on a cache hit and store the hooked HTML", async () => {
		const writr = new Writr("Hello SECRET", {
			renderOptions: { caching: true },
		});
		let calls = 0;
		writr.onHook(WritrHooks.afterRender, (data: { result: string }) => {
			calls += 1;
			data.result = data.result.replaceAll("SECRET", "SAFE");
		});

		const first = await writr.render();
		expect(first).toContain("SAFE");
		expect(first).not.toContain("SECRET");
		expect(writr.cache.get(writr.body, undefined, writr.content)).toEqual(
			first,
		);

		const second = await writr.render();
		expect(calls).toBe(2);
		expect(second).not.toContain("SECRET");
		expect(second).toContain("SAFE");
	});

	it("should apply afterRender on a synchronous cache hit and store the hooked HTML", () => {
		const writr = new Writr("Hello SECRET", {
			renderOptions: { caching: true },
		});
		let calls = 0;
		writr.onHook(WritrHooks.afterRender, (data: { result: string }) => {
			calls += 1;
			data.result = data.result.replaceAll("SECRET", "SAFE");
		});

		const first = writr.renderSync();
		expect(first).toContain("SAFE");
		expect(first).not.toContain("SECRET");
		expect(writr.cache.get(writr.body, undefined, writr.content)).toEqual(
			first,
		);

		const second = writr.renderSync();
		expect(calls).toBe(2);
		expect(second).not.toContain("SECRET");
		expect(second).toContain("SAFE");
	});

	it("should return non cached result via options", async () => {
		const writr = new Writr("# Hello World"); // By defualt cache is enabled
		const result = await writr.render();
		expect(result).toEqual('<h1 id="hello-world">Hello World</h1>');
		const result2 = await writr.render({ caching: false });
		expect(result2).toEqual('<h1 id="hello-world">Hello World</h1>');
	});

	it("should not serve rawHtml output to a render that disabled raw HTML", async () => {
		const content =
			"# Title\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(2)>\n";
		const writr = new Writr(content);
		const sanitized = await new Writr(content).render({ rawHtml: false });

		const permissive = await writr.render({ rawHtml: true });
		const hardened = await writr.render({ rawHtml: false });

		expect(permissive).toContain("<script>");
		expect(hardened).toEqual(sanitized);
		expect(hardened).not.toContain("<script>");
		expect(hardened).not.toContain("onerror");
	});

	it("should not serve rawHtml output to a renderSync that disabled raw HTML", () => {
		const content = "# Title\n\n<script>alert(1)</script>\n";
		const writr = new Writr(content);
		const sanitized = new Writr(content).renderSync({ rawHtml: false });

		writr.renderSync({ rawHtml: true });
		const hardened = writr.renderSync({ rawHtml: false });

		expect(hardened).toEqual(sanitized);
		expect(hardened).not.toContain("<script>");
	});

	it("should key the cache on the beforeRender-mutated body", async () => {
		const writr = new Writr("# Dashboard for {{user}}\n", {
			renderOptions: { caching: true },
		});
		const current = { user: "admin" };

		writr.onHook(WritrHooks.beforeRender, (data) => {
			data.body = data.body.replace("{{user}}", current.user);
		});

		const first = await writr.render();
		current.user = "viewer";
		const second = await writr.render();

		expect(first).toContain("admin");
		expect(second).toContain("viewer");
		expect(second).not.toContain("admin");
	});

	it("should key the cache on the beforeRender-mutated body synchronously", () => {
		const writr = new Writr("# Page for {{user}}\n", {
			renderOptions: { caching: true },
		});
		const current = { user: "admin" };

		writr.onHook(WritrHooks.beforeRender, (data) => {
			data.body = data.body.replace("{{user}}", current.user);
		});

		const first = writr.renderSync();
		current.user = "viewer";
		const second = writr.renderSync();

		expect(first).toContain("admin");
		expect(second).toContain("viewer");
		expect(second).not.toContain("admin");
	});

	it("should not let a beforeRender options mutation file output under another options key", async () => {
		const content = "# Title\n\n<script>alert(1)</script>\n";
		const writr = new Writr(content);

		// A hook disabling rawHtml cannot reach the engine, which was built from
		// the pre-hook options. The permissive output must therefore not be
		// stored under the hardened key.
		writr.onHook(WritrHooks.beforeRender, (data) => {
			data.options.rawHtml = false;
		});

		await writr.render({ rawHtml: true });

		const hardened = await writr.render({ rawHtml: false });
		const control = await new Writr(content).render({ rawHtml: false });

		expect(hardened).toEqual(control);
		expect(hardened).not.toContain("<script>");
	});

	it("should still cache an identical body", async () => {
		const writr = new Writr("# Hello World", {
			renderOptions: { caching: true },
		});

		const first = await writr.render();
		const second = await writr.render();

		expect(second).toEqual(first);
		expect(writr.cache.store.size).toEqual(1);
	});

	it("should honour a beforeRender hook that opts a request out of caching", async () => {
		const writr = new Writr("# Dashboard for {{user}}\n", {
			renderOptions: { caching: true },
		});

		// A hook may disable caching for a request through its public
		// `data.options`, the documented per-request opt-out.
		const request = { user: "admin" };
		writr.onHook(WritrHooks.beforeRender, (data) => {
			data.options.caching = false;
			data.body = data.body.replace("{{user}}", request.user);
		});

		const first = await writr.render({});
		expect(first).toContain("admin");
		expect(writr.cache.store.size).toEqual(0);

		request.user = "eve";
		const second = await writr.render({});
		expect(second).toContain("eve");
		expect(second).not.toContain("admin");
		expect(writr.cache.store.size).toEqual(0);
	});

	it("should honour a beforeRender cache opt-out on the synchronous path", () => {
		const writr = new Writr("# Dashboard for {{user}}\n", {
			renderOptions: { caching: true },
		});
		const request = { user: "admin" };

		writr.onHook(WritrHooks.beforeRender, (data) => {
			data.options.caching = false;
			data.body = data.body.replace("{{user}}", request.user);
		});

		const first = writr.renderSync({});
		expect(first).toContain("admin");
		expect(writr.cache.store.size).toEqual(0);

		request.user = "eve";
		expect(writr.renderSync({})).toContain("eve");
		expect(writr.cache.store.size).toEqual(0);
	});

	it("should still cache when the hook leaves caching enabled", async () => {
		const writr = new Writr("# Hello World", {
			renderOptions: { caching: true },
		});

		writr.onHook(WritrHooks.beforeRender, () => {
			/* observe only, caching untouched */
		});
		await writr.render({});

		expect(writr.cache.store.size).toEqual(1);
	});

	it("should not replay a plugin's output across a front matter change", async () => {
		const markdown = (layout: string) =>
			`---\nlayout: ${layout}\n---\n\n# Same body\n`;
		const writr = new Writr(markdown("admin"), {
			renderOptions: { caching: true },
		});

		// A plugin on the documented engine extension point can read front
		// matter, which the body omits, so the cache key must cover the source
		// as well as the body.
		writr.engine.use(() => (tree: { children: unknown[] }) => {
			tree.children.unshift({
				type: "element",
				tagName: "p",
				properties: {},
				children: [
					{ type: "text", value: `layout=${writr.frontMatter.layout}` },
				],
			});
		});

		const first = await writr.render();
		expect(first).toContain("layout=admin");

		writr.content = markdown("attacker");
		const second = await writr.render();

		expect(second).toContain("layout=attacker");
		expect(second).not.toContain("layout=admin");
	});

	it("should strip out the front matter on render", async () => {
		const writr = new Writr(blogPostWithMarkdown);
		const result = await writr.render();
		expect(result).to.not.contain(
			'title: "Understanding Async/Await in JavaScript"',
		);
		expect(result).to.contain('<h1 id="introduction">Introduction</h1>');
	});
});

describe("Writr rawHtml", () => {
	it("should strip raw HTML by default", async () => {
		const writr = new Writr('# Hello\n\n<div class="custom">content</div>');
		const result = await writr.render();
		expect(result).not.toContain("<div");
	});

	it("should preserve div tags with attributes when rawHtml is true", async () => {
		const writr = new Writr('# Hello\n\n<div class="custom">content</div>');
		const result = await writr.render({ rawHtml: true });
		expect(result).toContain('<div class="custom">content</div>');
	});

	it("should preserve iframe tags with attributes when rawHtml is true", async () => {
		const writr = new Writr(
			'# Hello\n\n<iframe src="https://example.com" width="560" height="315"></iframe>',
		);
		const result = await writr.render({ rawHtml: true });
		expect(result).toContain("<iframe");
		expect(result).toContain('src="https://example.com"');
		expect(result).toContain('width="560"');
	});

	it("should preserve raw HTML with renderSync when rawHtml is true", () => {
		const writr = new Writr('# Hello\n\n<div class="custom">content</div>');
		const result = writr.renderSync({ rawHtml: true });
		expect(result).toContain('<div class="custom">content</div>');
	});

	it("should strip raw HTML when rawHtml is explicitly false", async () => {
		const writr = new Writr('# Hello\n\n<div class="custom">content</div>');
		const result = await writr.render({ rawHtml: false });
		expect(result).not.toContain("<div");
	});

	it("should be settable via constructor options", () => {
		const writr = new Writr({
			renderOptions: {
				rawHtml: true,
			},
		});
		expect(writr.options.renderOptions?.rawHtml).toEqual(true);
	});
});

describe("Writr mdx HTML passthrough", () => {
	it("should preserve iframe tags with attributes when mdx is true", async () => {
		const writr = new Writr(
			'# Hello\n\n<iframe src="https://example.com" width="560" height="315"></iframe>',
		);
		const result = await writr.render({ mdx: true });
		expect(result).toContain("<iframe");
		expect(result).toContain('src="https://example.com"');
		expect(result).toContain('width="560"');
		expect(result).toContain('height="315"');
	});

	it("should preserve div tags with attributes when mdx is true", async () => {
		const writr = new Writr('# Hello\n\n<div class="custom">content</div>');
		const result = await writr.render({ mdx: true });
		expect(result).toContain('<div class="custom">');
		expect(result).toContain("content");
	});

	it("should preserve boolean attributes when mdx is true", async () => {
		const writr = new Writr('<video src="vid.mp4" controls></video>');
		const result = await writr.render({ mdx: true });
		expect(result).toContain("<video");
		expect(result).toContain('src="vid.mp4"');
		expect(result).toContain("controls");
	});

	it("should preserve inline HTML elements when mdx is true", async () => {
		const writr = new Writr('Hello <span style="color:red">world</span> there');
		const result = await writr.render({ mdx: true });
		expect(result).toContain('<span style="color:red">world</span>');
	});

	it("should preserve iframe tags with renderSync when mdx is true", () => {
		const writr = new Writr(
			'<iframe src="https://example.com" width="560"></iframe>',
		);
		const result = writr.renderSync({ mdx: true });
		expect(result).toContain("<iframe");
		expect(result).toContain('src="https://example.com"');
	});

	it("should render a fragment as a div when mdx is true", async () => {
		const writr = new Writr("<>fragment content</>");
		const result = await writr.render({ mdx: true });
		expect(result).toContain("<div>");
		expect(result).toContain("fragment content");
	});

	it("should handle elements with no attributes when mdx is true", async () => {
		const writr = new Writr("<section>hello</section>");
		const result = await writr.render({ mdx: true });
		expect(result).toContain("<section>");
		expect(result).toContain("hello");
	});

	it("should skip spread expression attributes and keep named attributes when mdx is true", async () => {
		const writr = new Writr('<Comp {...props} foo="bar" />\n');
		const result = await writr.render({ mdx: true });
		expect(result).toContain('foo="bar"');
		expect(result).not.toContain("props");
	});

	it("should skip expression attribute values when mdx is true", async () => {
		const writr = new Writr("<div data-x={42}>hello</div>");
		const result = await writr.render({ mdx: true });
		expect(result).toContain("<div>");
		expect(result).toContain("hello");
		expect(result).not.toContain("object");
		expect(result).not.toContain("42");
	});
});

describe("WritrFrontMatter", () => {
	test("should initialize with content and work from same object", () => {
		const writr = new Writr(productPageWithMarkdown);
		expect(writr.content).toBe(productPageWithMarkdown);
		const meta = writr.frontMatter;
		meta.title = "New Title 123";
		writr.frontMatter = meta;
		expect(writr.content).to.contain("New Title 123");
	});

	test("should return the raw front matter", () => {
		const writr = new Writr(productPageWithMarkdown);
		expect(writr.frontMatterRaw).to.not.contain("## Description");
		expect(writr.frontMatterRaw).to.contain('title: "Super Comfortable Chair"');
	});

	test("should return blank object with no frontmatter", () => {
		const markdown = "## Description\nThis is a description";
		const writr = new Writr(markdown);
		expect(writr.frontMatterRaw).toBe("");
		expect(writr.frontMatter).toStrictEqual({});
	});

	test("should return the body without front matter", () => {
		const writr = new Writr(blogPostWithMarkdown);
		expect(writr.body).to.contain("# Introduction");
		expect(writr.body).to.contain(
			"Using Async/Await makes your code cleaner and easier to understand by eliminating the need for complex callback chains or .then() methods.",
		);
		expect(writr.body).to.not.contain('title: "Super Comfortable Chair"');
		expect(writr.body.split("\n")).to.not.contain("---");
	});

	test("should return the front matter as an object", () => {
		const writr = new Writr(projectDocumentationWithMarkdown);
		const { frontMatter } = writr;
		expect(frontMatter).to.haveOwnProperty("title", "Project Documentation");
	});

	test("should return the front matter as an object with additional properties", () => {
		const writr = new Writr(markdownWithFrontMatterAndAdditional);
		expect(writr.frontMatter).to.haveOwnProperty("title", "Sample Title");
		expect(writr.frontMatter).to.haveOwnProperty("date", "2024-08-30");
		expect(writr.content).to.contain("---");
		expect(writr.content).to.contain("This is additional content.");
	});

	test("should set the front matter", () => {
		const writr = new Writr(projectDocumentationWithMarkdown);
		const meta = writr.frontMatter;
		meta.title = "New Title";
		if (!Array.isArray(meta.contributors)) {
			meta.contributors = [];
		}

		meta.contributors.push({ name: "Jane Doe", email: "jane@doe.org" });
		writr.frontMatter = meta;
		expect(writr.frontMatter.title).toBe("New Title");
		expect(writr.content).to.contain("New Title");
		expect(writr.content).to.contain("jane@doe.org");
	});

	test("should return a value from the front matter", () => {
		const writr = new Writr(blogPostWithMarkdown);
		expect(writr.getFrontMatterValue<string>("title")).toBe(
			"Understanding Async/Await in JavaScript",
		);
		expect(writr.getFrontMatterValue<string>("author")).toBe("Jane Doe");
		expect(writr.getFrontMatterValue<boolean>("draft")).toBe(false);
		expect(writr.getFrontMatterValue<string[]>("tags")).toStrictEqual([
			"async",
			"await",
			"ES6",
		]);
	});

	test("body should only contain the body", () => {
		const writr = new Writr(blogPostWithMarkdown);
		expect(writr.body.split("\n")[0]).to.contain("# Introduction");
	});

	test("should return the entire content if closing delimiter is not found", () => {
		const markdownWithIncompleteFrontMatter = `
	---
	title: "Sample Title"
	date: "2024-08-30"
	# Missing the closing delimiter
	
	# Markdown Content Here
	`;

		const frontMatter = new Writr(markdownWithIncompleteFrontMatter);
		const { body } = frontMatter;

		// The body should be the entire content since the closing delimiter is missing
		expect(body.trim()).toBe(markdownWithIncompleteFrontMatter.trim());
		expect(frontMatter.frontMatterRaw).toBe("");
	});

	test("should be able to parse front matter and get body", () => {
		const writr = new Writr(markdownWithFrontMatter as string);
		expect(writr.body).to.contain("# Markdown Content Here");
	});
	test("should not parse wrong front matter", () => {
		const writr = new Writr(markdownWithFrontMatterInOtherPlaces as string);
		expect(writr.body).to.contain("---");
	});
	test("should handle windows style line endings in front matter", () => {
		const markdown = "---\r\nfoo: bar\r\n---\r\n\r\n# Heading";
		const writr = new Writr(markdown);
		expect(writr.frontMatterRaw).toBe("---\r\nfoo: bar\r\n---\r\n");
		expect(writr.body).toBe("# Heading");
	});
	test("should handle front matter without trailing newline", () => {
		const markdown = "---\nfoo: bar\n---";
		const writr = new Writr(markdown);
		expect(writr.frontMatterRaw).toBe("---\nfoo: bar\n---");
		expect(writr.body).toBe("");
	});
	test("if frontMatter is not correct yaml it should emit an error and return {}", () => {
		const writr = new Writr(markdownWithBadFrontMatter as string);
		expect(writr.frontMatter).toStrictEqual({});
	});
});

describe("Writr Validation", () => {
	test("should validate valid markdown content", async () => {
		const writr = new Writr("# Hello World\n\nThis is valid markdown");
		const result: WritrValidateResult = await writr.validate();
		expect(result.valid).toBe(true);
		expect(result.error).toBeUndefined();
	});

	test("should validate valid markdown content synchronously", () => {
		const writr = new Writr("# Hello World\n\nThis is valid markdown");
		const result: WritrValidateResult = writr.validateSync();
		expect(result.valid).toBe(true);
		expect(result.error).toBeUndefined();
	});

	test("should validate markdown content passed as parameter", async () => {
		const writr = new Writr("# Original Content");
		const result = await writr.validate(
			"## Different Content\n\nThis is different",
		);
		expect(result.valid).toBe(true);
		expect(result.error).toBeUndefined();
		// Original content should be preserved
		expect(writr.markdown).toBe("# Original Content");
	});

	test("should validate markdown content passed as parameter synchronously", () => {
		const writr = new Writr("# Original Content");
		const result = writr.validateSync(
			"## Different Content\n\nThis is different",
		);
		expect(result.valid).toBe(true);
		expect(result.error).toBeUndefined();
		// Original content should be preserved
		expect(writr.markdown).toBe("# Original Content");
	});

	test("should handle validation with custom render options", async () => {
		const writr = new Writr("# Hello :smile:");
		const result = await writr.validate(undefined, { emoji: true });
		expect(result.valid).toBe(true);
		expect(result.error).toBeUndefined();
	});

	test("should validate complex markdown with tables and code blocks", async () => {
		const complexMarkdown = `
# Complex Document

## Table
| Column 1 | Column 2 |
|----------|----------|
| Value 1  | Value 2  |

## Code Block
\`\`\`javascript
const hello = "world";
console.log(hello);
\`\`\`

## Math
$x^2 + y^2 = z^2$
`;
		const writr = new Writr();
		const result = await writr.validate(complexMarkdown);
		expect(result.valid).toBe(true);
		expect(result.error).toBeUndefined();
	});

	test("should preserve original content after validation with different content", async () => {
		const originalContent = "# Original";
		const testContent = "## Test";
		const writr = new Writr(originalContent);

		await writr.validate(testContent);
		expect(writr.markdown).toBe(originalContent);

		const result = await writr.render();
		expect(result).toContain("<h1");
		expect(result).toContain("Original</h1>");
	});

	test("should preserve original content after validation with different content synchronously", () => {
		const originalContent = "# Original";
		const testContent = "## Test";
		const writr = new Writr(originalContent);

		writr.validateSync(testContent);
		expect(writr.markdown).toBe(originalContent);

		const result = writr.renderSync();
		expect(result).toContain("<h1");
		expect(result).toContain("Original</h1>");
	});

	test("should return error when validation fails", async () => {
		const writr = new Writr("# Valid Content");
		const customPlugin = () => {
			throw new Error("Custom Plugin Error: Validation failed.");
		};

		writr.engine.use(customPlugin);
		const result = await writr.validate();

		expect(result.valid).toBe(false);
		expect(result.error).toBeDefined();
		expect(result.error?.message).toContain(
			"Custom Plugin Error: Validation failed",
		);
	});

	test("should return error when validation fails synchronously", () => {
		const writr = new Writr("# Valid Content");
		writr.on("error", () => {});
		const customPlugin = () => {
			throw new Error("Custom Plugin Error: Validation failed.");
		};

		writr.engine.use(customPlugin);
		const result = writr.validateSync();

		expect(result.valid).toBe(false);
		expect(result.error).toBeDefined();
		expect(result.error?.message).toContain(
			"Custom Plugin Error: Validation failed",
		);
	});

	test("should return error when validating external content that fails", async () => {
		const originalContent = "# Original";
		const writr = new Writr(originalContent);
		const customPlugin = () => {
			throw new Error("Plugin Error: Invalid markdown");
		};

		writr.engine.use(customPlugin);
		const result = await writr.validate("## Test Content");

		expect(result.valid).toBe(false);
		expect(result.error).toBeDefined();
		expect(result.error?.message).toContain("Plugin Error: Invalid markdown");
		// Original content should be restored even after error
		expect(writr.markdown).toBe(originalContent);
	});

	test("should return error when validating external content that fails synchronously", () => {
		const originalContent = "# Original";
		const writr = new Writr(originalContent);
		writr.on("error", () => {});
		const customPlugin = () => {
			throw new Error("Plugin Error: Invalid markdown");
		};

		writr.engine.use(customPlugin);
		const result = writr.validateSync("## Test Content");

		expect(result.valid).toBe(false);
		expect(result.error).toBeDefined();
		expect(result.error?.message).toContain("Plugin Error: Invalid markdown");
		// Original content should be restored even after error
		expect(writr.markdown).toBe(originalContent);
	});

	test("should properly restore content after validation error with external content", async () => {
		const originalContent = "# Original Content";
		const testContent = "## Test Content";
		const writr = new Writr(originalContent);

		// Add a plugin that fails
		const customPlugin = () => {
			throw new Error("Render failed");
		};
		writr.engine.use(customPlugin);

		// Validate with external content (should fail)
		const result = await writr.validate(testContent);
		expect(result.valid).toBe(false);

		// Original content should be restored
		expect(writr.markdown).toBe(originalContent);
		expect(writr.content).toBe(originalContent);
	});

	test("should properly restore content after validation error with external content synchronously", () => {
		const originalContent = "# Original Content";
		const testContent = "## Test Content";
		const writr = new Writr(originalContent);
		writr.on("error", () => {});

		// Add a plugin that fails
		const customPlugin = () => {
			throw new Error("Render failed");
		};
		writr.engine.use(customPlugin);

		// Validate with external content (should fail)
		const result = writr.validateSync(testContent);
		expect(result.valid).toBe(false);

		// Original content should be restored
		expect(writr.markdown).toBe(originalContent);
		expect(writr.content).toBe(originalContent);
	});

	test("should disable caching during validation even with caching options", async () => {
		const writr = new Writr("# Test Content");

		// First render with caching to populate cache
		await writr.render({ caching: true });

		// Modify content
		writr.content = "# Modified Content";

		// Validate with caching option - should still validate the new content
		const result = await writr.validate(undefined, { caching: true });
		expect(result.valid).toBe(true);

		// Verify validation used current content, not cached
		const html = await writr.render();
		expect(html).toContain("Modified Content");
	});

	test("should disable caching during validation even with caching options synchronously", () => {
		const writr = new Writr("# Test Content");

		// First render with caching to populate cache
		writr.renderSync({ caching: true });

		// Modify content
		writr.content = "# Modified Content";

		// Validate with caching option - should still validate the new content
		const result = writr.validateSync(undefined, { caching: true });
		expect(result.valid).toBe(true);

		// Verify validation used current content, not cached
		const html = writr.renderSync();
		expect(html).toContain("Modified Content");
	});
});

describe("Writr Files", async () => {
	test("should be able to save and load a file", async () => {
		const writr = new Writr(productPageWithMarkdown);
		const path = "./test/fixtures/sample.md";
		await writr.saveToFile(path);
		const writr2 = new Writr();
		await writr2.loadFromFile(path);
		expect(writr2.content).to.contain("Super Comfortable Chair");
		await fs.promises.unlink(path);
	});
	test("should be able to save and load a file with front matter sync", () => {
		const writr = new Writr(blogPostWithMarkdown);
		const path = "./test/fixtures/sample2.md";
		writr.saveToFileSync(path);
		const writr2 = new Writr();
		writr2.loadFromFileSync(path);
		expect(writr2.content).to.contain(
			"Understanding Async/Await in JavaScript",
		);
		fs.unlinkSync(path);
	});
});

describe("Writr Error Emission", () => {
	test("should emit error when render fails", async () => {
		const writr = new Writr("# Hello World");
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		const customPlugin = () => {
			throw new Error("Custom Plugin Error: Render failed");
		};

		writr.engine.use(customPlugin);

		try {
			await writr.render();
		} catch {
			// Expected to throw
		}

		expect(emittedError).toBeDefined();
		expect((emittedError as Error).message).toContain("Render failed");
	});

	test("should emit error when renderSync fails", () => {
		const writr = new Writr("# Hello World");
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		const customPlugin = () => {
			throw new Error("Custom Plugin Error: RenderSync failed");
		};

		writr.engine.use(customPlugin);

		try {
			writr.renderSync();
		} catch {
			// Expected to throw
		}

		expect(emittedError).toBeDefined();
		expect((emittedError as Error).message).toContain("RenderSync failed");
	});

	test("should return invalid result when validate fails", async () => {
		const writr = new Writr("# Hello World");

		const customPlugin = () => {
			throw new Error("Custom Plugin Error: Validation failed");
		};

		writr.engine.use(customPlugin);

		const result = await writr.validate();

		expect(result.valid).toBe(false);
		expect(result.error).toBeDefined();
		expect(result.error?.message).toContain("Validation failed");
	});

	test("should emit error when validateSync fails", () => {
		const writr = new Writr("# Hello World");
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		const customPlugin = () => {
			throw new Error("Custom Plugin Error: ValidateSync failed");
		};

		writr.engine.use(customPlugin);

		const result = writr.validateSync();

		expect(result.valid).toBe(false);
		expect(emittedError).toBeDefined();
		expect((emittedError as Error).message).toContain("ValidateSync failed");
	});

	test("should emit error when renderReact fails", async () => {
		const writr = new Writr("# Hello World");
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		const customPlugin = () => {
			throw new Error("Custom Plugin Error: RenderReact failed");
		};

		writr.engine.use(customPlugin);

		try {
			await writr.renderReact();
		} catch {
			// Expected to throw
		}

		expect(emittedError).toBeDefined();
		expect((emittedError as Error).message).toContain("RenderReact failed");
	});

	test("should emit error when renderReactSync fails", () => {
		const writr = new Writr("# Hello World");
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		const customPlugin = () => {
			throw new Error("Custom Plugin Error: RenderReactSync failed");
		};

		writr.engine.use(customPlugin);

		try {
			writr.renderReactSync();
		} catch {
			// Expected to throw
		}

		expect(emittedError).toBeDefined();
		expect((emittedError as Error).message).toContain("RenderReactSync failed");
	});

	test("should handle renderToFile error with invalid file path", async () => {
		const writr = new Writr("# Hello World", { throwOnEmptyListeners: false });
		await writr.renderToFile("/non-existent-root-path/\0invalid.html");
	});

	test("should handle renderToFileSync error with invalid file path", () => {
		const writr = new Writr("# Hello World", { throwOnEmptyListeners: false });
		writr.renderToFileSync("/non-existent-root-path/\0invalid.html");
	});

	test("should return empty string when renderReact parse fails", async () => {
		const writr = new Writr("# Hello World", { throwOnEmptyListeners: false });
		const result = await writr.renderReact(undefined, {
			replace: () => {
				throw new Error("Parse error");
			},
		});
		expect(result).toBe("");
	});

	test("should return empty string when renderReactSync parse fails", () => {
		const writr = new Writr("# Hello World", { throwOnEmptyListeners: false });
		const result = writr.renderReactSync(undefined, {
			replace: () => {
				throw new Error("Parse error");
			},
		});
		expect(result).toBe("");
	});

	test("should not overwrite an existing file when rendering fails", async () => {
		const writr = new Writr("# Hello World", { throwOnEmptyListeners: false });
		const filePath = "./test/fixtures/temp-render/published.html";

		writr.on("error", () => {
			/* consume the emitted failure */
		});
		await writr.renderToFile(filePath);
		const published = fs.readFileSync(filePath, "utf8");
		expect(published).toEqual('<h1 id="hello-world">Hello World</h1>');

		const failingErrors: Error[] = [];
		const failing = new Writr("# Different content", {
			throwOnEmptyListeners: false,
		});
		failing.engine.use(() => {
			throw new Error("RenderToFile failure");
		});
		failing.on("error", (error: Error) => {
			failingErrors.push(error);
		});

		await failing.renderToFile(filePath);

		// Prove the render actually failed, so the assertion below cannot pass
		// just because a successful render wrote identical bytes.
		expect(failingErrors.map((error) => error.message)).toEqual([
			"RenderToFile failure",
		]);
		expect(fs.readFileSync(filePath, "utf8")).toEqual(published);
	});

	test("should not overwrite an existing file when renderToFileSync fails", () => {
		const writr = new Writr("# Hello World", { throwOnEmptyListeners: false });
		const filePath = "./test/fixtures/temp-render/published-sync.html";

		writr.on("error", () => {
			/* consume the emitted failure */
		});
		writr.renderToFileSync(filePath);
		const published = fs.readFileSync(filePath, "utf8");
		expect(published).toEqual('<h1 id="hello-world">Hello World</h1>');

		const failingErrors: Error[] = [];
		const failing = new Writr("# Different content", {
			throwOnEmptyListeners: false,
		});
		failing.engine.use(() => {
			throw new Error("RenderToFileSync failure");
		});
		failing.on("error", (error: Error) => {
			failingErrors.push(error);
		});

		failing.renderToFileSync(filePath);

		expect(failingErrors.map((error) => error.message)).toEqual([
			"RenderToFileSync failure",
		]);
		expect(fs.readFileSync(filePath, "utf8")).toEqual(published);
	});

	test("should still write an empty file for a legitimately empty document", async () => {
		const writr = new Writr("", { throwOnEmptyListeners: false });
		const filePath = "./test/fixtures/temp-render/empty.html";

		writr.on("error", () => {
			/* no failure expected */
		});
		await writr.renderToFile(filePath);

		expect(fs.existsSync(filePath)).toEqual(true);
		expect(fs.readFileSync(filePath, "utf8")).toEqual("");
	});

	test("should emit error when renderToFile fails", async () => {
		const writr = new Writr("# Hello World");
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		const customPlugin = () => {
			throw new Error("Custom Plugin Error: RenderToFile failed");
		};

		writr.engine.use(customPlugin);

		await writr.renderToFile("./test/fixtures/output.html");

		expect(emittedError).toBeDefined();
		expect((emittedError as Error).message).toContain("RenderToFile failed");
	});

	test("should emit error when renderToFileSync fails", () => {
		const writr = new Writr("# Hello World");
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		const customPlugin = () => {
			throw new Error("Custom Plugin Error: RenderToFileSync failed");
		};

		writr.engine.use(customPlugin);

		writr.renderToFileSync("./test/fixtures/output.html");

		expect(emittedError).toBeDefined();
		expect((emittedError as Error).message).toContain(
			"RenderToFileSync failed",
		);
	});

	test("should emit error when loadFromFile fails with invalid path", async () => {
		const writr = new Writr();
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		await writr.loadFromFile("./non-existent-file.md");

		expect(emittedError).toBeDefined();
		expect((emittedError as Error).message).toContain("ENOENT");
	});

	test("should emit error when loadFromFileSync fails with invalid path", () => {
		const writr = new Writr();
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		writr.loadFromFileSync("./non-existent-file.md");

		expect(emittedError).toBeDefined();
		expect((emittedError as Error).message).toContain("ENOENT");
	});

	test("should emit error when saveToFile fails with invalid path", async () => {
		const writr = new Writr("# Hello World");
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		await writr.saveToFile("/non-existent-root-path/\0invalid");

		expect(emittedError).toBeDefined();
	});

	test("should emit error when saveToFileSync fails with invalid path", () => {
		const writr = new Writr("# Hello World");
		let emittedError: unknown;

		writr.on("error", (error) => {
			emittedError = error;
		});

		writr.saveToFileSync("/non-existent-root-path/\0invalid");

		expect(emittedError).toBeDefined();
	});
});

describe("Writr AI Integration", () => {
	it("should have ai undefined when no ai option is provided", () => {
		const writr = new Writr("# Hello World");
		expect(writr.ai).toBeUndefined();
	});

	it("should have ai undefined when options are provided without ai", () => {
		const writr = new Writr("# Hello World", { throwOnEmitError: true });
		expect(writr.ai).toBeUndefined();
	});

	it("should create a WritrAI instance when ai option is provided", async () => {
		const { MockLanguageModelV3 } = await import("ai/test");
		const { WritrAI } = await import("../src/writr-ai.js");
		const model = new MockLanguageModelV3({
			doGenerate: async () => ({
				content: [
					{ type: "text" as const, text: JSON.stringify({ title: "Test" }) },
				],
				finishReason: { unified: "stop" as const, raw: undefined },
				usage: {
					inputTokens: {
						total: 10,
						noCache: undefined,
						cacheRead: undefined,
						cacheWrite: undefined,
					},
					outputTokens: { total: 20, text: undefined, reasoning: undefined },
				},
				warnings: [],
			}),
		});

		const writr = new Writr("# Hello World", { ai: { model } });
		expect(writr.ai).toBeDefined();
		expect(writr.ai).toBeInstanceOf(WritrAI);
	});

	it("should be able to call ai methods via writr.ai", async () => {
		const { MockLanguageModelV3 } = await import("ai/test");
		const model = new MockLanguageModelV3({
			doGenerate: async () => ({
				content: [
					{
						type: "text" as const,
						text: JSON.stringify({ title: "Generated Title" }),
					},
				],
				finishReason: { unified: "stop" as const, raw: undefined },
				usage: {
					inputTokens: {
						total: 10,
						noCache: undefined,
						cacheRead: undefined,
						cacheWrite: undefined,
					},
					outputTokens: { total: 20, text: undefined, reasoning: undefined },
				},
				warnings: [],
			}),
		});

		const writr = new Writr("# Hello World\n\nSome content here for testing.", {
			ai: { model },
		});
		const metadata = await writr.ai?.getMetadata({ title: true });
		expect(metadata?.title).toBe("Generated Title");
	});

	it("should pass ai options through to WritrAI including cache", async () => {
		const { MockLanguageModelV3 } = await import("ai/test");
		const model = new MockLanguageModelV3({
			doGenerate: async () => ({
				content: [
					{ type: "text" as const, text: JSON.stringify({ title: "Cached" }) },
				],
				finishReason: { unified: "stop" as const, raw: undefined },
				usage: {
					inputTokens: {
						total: 10,
						noCache: undefined,
						cacheRead: undefined,
						cacheWrite: undefined,
					},
					outputTokens: { total: 20, text: undefined, reasoning: undefined },
				},
				warnings: [],
			}),
		});

		const writr = new Writr("# Hello", { ai: { model, cache: true } });
		expect(writr.ai).toBeDefined();
		expect(writr.ai?.cache).toBeDefined();
	});
});
