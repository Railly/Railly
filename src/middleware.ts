import { defineMiddleware, sequence } from "astro:middleware";
import { createAstroTelemetryMiddleware } from "@crafter/telemetry/astro";
import { getAgentMarkdown, getNotFoundMarkdown } from "@/lib/agent-content";
import {
	appendNegotiationHeaders,
	isDocumentRequest,
	preferredRepresentation,
} from "@/lib/content-negotiation";

const markdownHeaders = () => {
	const headers = new Headers({
		"Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400",
		"Content-Type": "text/markdown; charset=utf-8",
		Link: '</llms.txt>; rel="describedby"',
	});
	appendNegotiationHeaders(headers);
	return headers;
};

const telemetry = createAstroTelemetryMiddleware({
	app: "railly",
	repo: "Railly/Railly",
	release: process.env.VERCEL_GIT_COMMIT_SHA,
	ingestUrl: process.env.CRAFTER_TELEMETRY_INGEST_TOKEN
		? process.env.CRAFTER_TELEMETRY_INGEST_URL
		: undefined,
	ingestToken: process.env.CRAFTER_TELEMETRY_INGEST_TOKEN,
	timeoutMs: 750,
});

const trace = defineMiddleware(({ request, url, locals }, next) => {
	if (process.env.CRAFTER_TELEMETRY === "0") return next();
	const path = new URL(url.origin);
	path.pathname = url.pathname;
	return telemetry(
		{ request, url: path, locals: locals as Record<string, unknown> },
		next,
	);
});

const negotiate = defineMiddleware(async ({ request, url }, next) => {
	if (url.pathname.startsWith("/api/")) {
		const response = await next();
		if (
			response.status !== 404 ||
			response.headers.get("Content-Type")?.includes("application/json")
		) {
			return response;
		}
		return new Response(
			request.method === "HEAD"
				? null
				: JSON.stringify({
						error: {
							code: "API_ROUTE_NOT_FOUND",
							message: `No public API route exists at ${url.pathname}.`,
							resolution:
								"Inspect the OpenAPI document and retry with a documented path and method.",
							documentation: new URL("/openapi.json", url).toString(),
						},
					}),
			{
				status: 404,
				headers: {
					"Cache-Control": "public, max-age=60, s-maxage=60",
					"Content-Type": "application/json; charset=utf-8",
					Link: '</openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"',
				},
			},
		);
	}

	if (!isDocumentRequest(request, url.pathname)) return next();

	const representation = preferredRepresentation(request.headers.get("Accept"));
	if (!representation) {
		const headers = new Headers({
			"Content-Type": "text/plain; charset=utf-8",
		});
		appendNegotiationHeaders(headers);
		return new Response(
			"Not acceptable. Available representations: text/html, text/markdown.\n",
			{
				status: 406,
				headers,
			},
		);
	}

	if (representation === "markdown") {
		const markdown = getAgentMarkdown(url.pathname);
		if (markdown) {
			return new Response(request.method === "HEAD" ? null : markdown, {
				status: 200,
				headers: markdownHeaders(),
			});
		}
	}

	const response = await next();
	appendNegotiationHeaders(response.headers);
	response.headers.append(
		"Link",
		`<${url.pathname}>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"`,
	);

	if (representation === "markdown") {
		if (response.status === 404) {
			return new Response(
				request.method === "HEAD" ? null : getNotFoundMarkdown(url.pathname),
				{
					status: 404,
					headers: markdownHeaders(),
				},
			);
		}
		if (response.ok) {
			const fallback = `# ${url.pathname} | Railly Hugo\n\nThis page exists on railly.dev, but a detailed Markdown representation is not yet published.\n\n- [Open the canonical HTML page](${url.toString()})\n- [Developer resources](${new URL("/developers", url).toString()})\n- [Sitemap](${new URL("/sitemap-index.xml", url).toString()})\n`;
			return new Response(request.method === "HEAD" ? null : fallback, {
				status: response.status,
				headers: markdownHeaders(),
			});
		}
	}

	return response;
});

const serve = sequence(trace, negotiate);

export const onRequest = defineMiddleware((context, next) =>
	context.isPrerendered ? next() : serve(context, next),
);
