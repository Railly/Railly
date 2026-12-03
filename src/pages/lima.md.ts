import type { APIRoute } from "astro";
import { appendNegotiationHeaders } from "@/lib/content-negotiation";
import { buildLimaMarkdown } from "@/lib/lima-workshop";

const body = buildLimaMarkdown();

export const GET: APIRoute = () => {
	const headers = new Headers({
		"Cache-Control": "public, s-maxage=300, stale-while-revalidate=86400",
		"Content-Type": "text/markdown; charset=utf-8",
		Link: '</llms.txt>; rel="describedby"',
		"X-Content-Type-Options": "nosniff",
	});
	appendNegotiationHeaders(headers);
	return new Response(body, { headers });
};
