import type { APIRoute } from "astro";
import { resolveLimaKv, resolveLimaSecret } from "@/lib/lima-kv";
import { getCachedLimaTally, handleLimaPost } from "@/lib/lima-store";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
	if (url.search) {
		return new Response(
			JSON.stringify({
				ok: false,
				error: {
					code: "UNEXPECTED_QUERY",
					message: "Este endpoint no acepta parámetros de consulta.",
				},
			}),
			{
				status: 400,
				headers: {
					"Content-Type": "application/json; charset=utf-8",
					"Cache-Control": "no-store",
				},
			},
		);
	}

	try {
		const tally = await getCachedLimaTally(resolveLimaKv());
		return new Response(JSON.stringify({ ok: true, tally }), {
			status: 200,
			headers: {
				"Content-Type": "application/json; charset=utf-8",
				"Cache-Control": import.meta.env.DEV
					? "no-store"
					: "public, s-maxage=15, stale-while-revalidate=60",
			},
		});
	} catch {
		return new Response(
			JSON.stringify({
				ok: false,
				error: {
					code: "SERVER_ERROR",
					message: "No se pudo leer el marcador.",
				},
			}),
			{
				status: 500,
				headers: {
					"Content-Type": "application/json; charset=utf-8",
					"Cache-Control": "no-store",
				},
			},
		);
	}
};

export const POST: APIRoute = async ({ request, clientAddress }) => {
	try {
		const outcome = await handleLimaPost(request, clientAddress || "", {
			kv: resolveLimaKv(),
			secret: resolveLimaSecret(),
			isDev: Boolean(import.meta.env.DEV),
			resendApiKey:
				import.meta.env.RESEND_WORKSHOP_API_KEY ||
				process.env.RESEND_WORKSHOP_API_KEY,
			limaSegmentId:
				import.meta.env.RESEND_LIMA_SEGMENT_ID ||
				process.env.RESEND_LIMA_SEGMENT_ID,
			tasteSegmentId:
				import.meta.env.RESEND_TASTEHACKING_SEGMENT_ID ||
				process.env.RESEND_TASTEHACKING_SEGMENT_ID,
		});

		const headers = new Headers({
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
		});
		if (outcome.headers) {
			for (const [k, v] of Object.entries(outcome.headers)) {
				headers.set(k, v);
			}
		}

		return new Response(JSON.stringify(outcome.body), {
			status: outcome.status,
			headers,
		});
	} catch {
		return new Response(
			JSON.stringify({
				ok: false,
				error: {
					code: "SERVER_ERROR",
					message: "Error interno al guardar tu voto.",
				},
			}),
			{
				status: 500,
				headers: {
					"Content-Type": "application/json; charset=utf-8",
					"Cache-Control": "no-store",
				},
			},
		);
	}
};
