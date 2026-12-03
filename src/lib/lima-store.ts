import { createHash } from "node:crypto";
import {
	deriveLimaSalt,
	signLimaEditToken,
	signLimaFormToken,
	verifyLimaEditToken,
	verifyLimaFormToken,
} from "./lima-token";
import {
	LIMA_AGENT_THRESHOLD,
	LIMA_MAX_BODY_BYTES,
	LIMA_PICK_SLUGS,
	LIMA_PUBLIC_THRESHOLD,
	type LimaPickSlug,
	type ValidLimaSubmission,
	validateLimaSubmission,
} from "./lima-workshop";

export interface LimaKvClient {
	get<T>(key: string): Promise<T | null>;
	set(
		key: string,
		value: unknown,
		opts?: { ex?: number; nx?: boolean },
	): Promise<unknown>;
	del(key: string): Promise<unknown>;
	incr(key: string): Promise<number>;
	expire(key: string, seconds: number): Promise<unknown>;
	hgetall<T extends Record<string, unknown>>(key: string): Promise<T | null>;
	hincrby(key: string, field: string, increment: number): Promise<number>;
	sadd?(key: string, member: string): Promise<unknown>;
}

export interface StoredLimaVote {
	emailHash: string;
	email: string;
	pick: LimaPickSlug;
	alt: ValidLimaSubmission["alt"];
	pickAgent: LimaPickSlug | null;
	src: ValidLimaSubmission["src"];
	duration: ValidLimaSubmission["duration"];
	priceRange: ValidLimaSubmission["priceRange"];
	schedule: ValidLimaSubmission["schedule"];
	why: string;
	topic: string;
	whatsapp: string | null;
	tasteOptIn: boolean;
	resendSynced: boolean;
	createdAt: string;
	updatedAt: string;
}

export interface LimaTallySummary {
	total: number;
	publicUnlocked: boolean;
	publicThreshold: number;
	remainingForPublicBoard: number;
	agentTotal: number;
	overrideTotal: number;
	overrideRate: number;
	agentUnlocked: boolean;
	agentThreshold: number;
	remainingForAgentBoard: number;
	human: Record<LimaPickSlug, number>;
	agent: Record<LimaPickSlug, number>;
}

export interface LimaEnvConfig {
	kv: LimaKvClient | null;
	secret?: string;
	isDev: boolean;
	resendApiKey?: string;
	limaSegmentId?: string;
	tasteSegmentId?: string;
	allowedOrigins?: string[];
	fetcher?: typeof fetch;
	now?: () => number;
}

export const RATE_LIMIT_15M = 5;
export const RATE_LIMIT_DAY = 15;
export const GLOBAL_DAILY_CAP = 500;
const TALLY_CACHE_TTL_MS = 15_000;

const KEYS = {
	humanTally: "lima:tally:human",
	agentTally: "lima:tally:agent",
	meta: "lima:meta",
	durationTally: "lima:tally:duration",
	priceTally: "lima:tally:price",
	scheduleTally: "lima:tally:schedule",
	voters: "lima:voters",
	resendPending: "lima:resend:pending",
	vote: (emailHash: string) => `lima:vote:${emailHash}`,
	emailLock: (emailHash: string) => `lima:lock:email:${emailHash}`,
	usedNonce: (nonce: string) => `lima:nonce:${nonce}`,
	rl15m: (ipHash: string, bucket: number) => `lima:rl:15m:${ipHash}:${bucket}`,
	rlDay: (ipHash: string, day: string) => `lima:rl:day:${ipHash}:${day}`,
	rlGlobal: (day: string) => `lima:rl:global:${day}`,
};

function sha256Hex(value: string, salt: string): string {
	return createHash("sha256")
		.update(`${salt}:${value}`)
		.digest("hex")
		.slice(0, 32);
}

function emptyCounts(): Record<LimaPickSlug, number> {
	return {
		taste: 0,
		harness: 0,
		studio: 0,
		reverse: 0,
		custom: 0,
		none: 0,
	};
}

function toNonNegInt(v: unknown): number {
	const n = Number(v);
	if (!Number.isFinite(n) || n < 0) return 0;
	return Math.floor(n);
}

export function createMemoryKv(): LimaKvClient {
	const values = new Map<string, { val: unknown; exp?: number }>();
	const hashes = new Map<string, Map<string, number>>();
	const sets = new Map<string, Set<string>>();

	const isExpired = (entry: { exp?: number }) =>
		entry.exp != null && Date.now() > entry.exp;

	return {
		async get<T>(key: string): Promise<T | null> {
			const entry = values.get(key);
			if (!entry) return null;
			if (isExpired(entry)) {
				values.delete(key);
				return null;
			}
			return entry.val as T;
		},
		async set(
			key: string,
			value: unknown,
			opts?: { ex?: number; nx?: boolean },
		) {
			const existing = values.get(key);
			if (opts?.nx && existing && !isExpired(existing)) {
				return null;
			}
			values.set(key, {
				val: value,
				exp: opts?.ex ? Date.now() + opts.ex * 1000 : undefined,
			});
			return "OK";
		},
		async del(key: string) {
			values.delete(key);
			return 1;
		},
		async incr(key: string): Promise<number> {
			const existing = await this.get<number>(key);
			const next = (typeof existing === "number" ? existing : 0) + 1;
			const prev = values.get(key);
			values.set(key, { val: next, exp: prev?.exp });
			return next;
		},
		async expire(key: string, seconds: number) {
			const entry = values.get(key);
			if (entry) {
				entry.exp = Date.now() + seconds * 1000;
			}
			return 1;
		},
		async hgetall<T extends Record<string, unknown>>(
			key: string,
		): Promise<T | null> {
			const h = hashes.get(key);
			if (!h) return null;
			return Object.fromEntries(h.entries()) as T;
		},
		async hincrby(
			key: string,
			field: string,
			increment: number,
		): Promise<number> {
			let h = hashes.get(key);
			if (!h) {
				h = new Map();
				hashes.set(key, h);
			}
			const next = (h.get(field) ?? 0) + increment;
			h.set(field, next);
			return next;
		},
		async sadd(key: string, member: string) {
			let s = sets.get(key);
			if (!s) {
				s = new Set();
				sets.set(key, s);
			}
			s.add(member);
			return 1;
		},
	};
}

let tallyCache: { data: LimaTallySummary; expiresAt: number } | null = null;

export function clearLimaTallyCache(): void {
	tallyCache = null;
}

export async function getLimaTally(
	kv: LimaKvClient | null,
): Promise<LimaTallySummary> {
	const human = emptyCounts();
	const agent = emptyCounts();

	if (!kv) {
		return {
			total: 0,
			publicUnlocked: false,
			publicThreshold: LIMA_PUBLIC_THRESHOLD,
			remainingForPublicBoard: LIMA_PUBLIC_THRESHOLD,
			agentTotal: 0,
			overrideTotal: 0,
			overrideRate: 0,
			agentUnlocked: false,
			agentThreshold: LIMA_AGENT_THRESHOLD,
			remainingForAgentBoard: LIMA_AGENT_THRESHOLD,
			human,
			agent,
		};
	}

	const [humanRaw, agentRaw, metaRaw] = await Promise.all([
		kv.hgetall<Record<string, unknown>>(KEYS.humanTally),
		kv.hgetall<Record<string, unknown>>(KEYS.agentTally),
		kv.hgetall<Record<string, unknown>>(KEYS.meta),
	]);

	const total = toNonNegInt(metaRaw?.total);
	const publicUnlocked = total >= LIMA_PUBLIC_THRESHOLD;
	const agentTotal = toNonNegInt(metaRaw?.agentTotal);
	const overrideTotal = toNonNegInt(metaRaw?.overrideTotal);
	const agentUnlocked = agentTotal >= LIMA_AGENT_THRESHOLD;

	if (publicUnlocked) {
		for (const slug of LIMA_PICK_SLUGS) {
			human[slug] = toNonNegInt(humanRaw?.[slug]);
		}
	}

	if (agentUnlocked) {
		for (const slug of LIMA_PICK_SLUGS) {
			agent[slug] = toNonNegInt(agentRaw?.[slug]);
		}
	}

	return {
		total,
		publicUnlocked,
		publicThreshold: LIMA_PUBLIC_THRESHOLD,
		remainingForPublicBoard: Math.max(0, LIMA_PUBLIC_THRESHOLD - total),
		agentTotal,
		overrideTotal,
		overrideRate:
			agentUnlocked && agentTotal > 0
				? Math.round((overrideTotal / agentTotal) * 100)
				: 0,
		agentUnlocked,
		agentThreshold: LIMA_AGENT_THRESHOLD,
		remainingForAgentBoard: Math.max(0, LIMA_AGENT_THRESHOLD - agentTotal),
		human,
		agent,
	};
}

export async function getCachedLimaTally(
	kv: LimaKvClient | null,
	now = Date.now(),
): Promise<LimaTallySummary> {
	if (tallyCache && now < tallyCache.expiresAt) {
		return tallyCache.data;
	}
	try {
		const data = await getLimaTally(kv);
		tallyCache = { data, expiresAt: now + TALLY_CACHE_TTL_MS };
		return data;
	} catch {
		if (tallyCache) return tallyCache.data;
		return getLimaTally(null);
	}
}

export function isAllowedOrigin(
	requestOrigin: string | null,
	requestUrlOrigin: string,
	allowedOrigins?: string[],
): boolean {
	if (!requestOrigin) return false;
	const allowed = new Set<string>([
		requestUrlOrigin,
		"https://www.railly.dev",
		"https://railly.dev",
		...(allowedOrigins ?? []),
	]);
	return allowed.has(requestOrigin);
}

async function readBoundedJson(
	request: Request,
	maxBytes: number,
): Promise<
	| { ok: true; data: unknown }
	| { ok: false; status: number; code: string; message: string }
> {
	const contentLength = request.headers.get("content-length");
	if (contentLength) {
		const len = Number(contentLength);
		if (Number.isFinite(len) && len > maxBytes) {
			return {
				ok: false,
				status: 413,
				code: "PAYLOAD_TOO_LARGE",
				message: "El envío excede el tamaño permitido.",
			};
		}
	}

	if (!request.body) {
		return {
			ok: false,
			status: 400,
			code: "INVALID_JSON",
			message: "JSON inválido.",
		};
	}

	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel().catch(() => {});
				return {
					ok: false,
					status: 413,
					code: "PAYLOAD_TOO_LARGE",
					message: "El envío excede el tamaño permitido.",
				};
			}
			chunks.push(value);
		}
	} catch {
		return {
			ok: false,
			status: 400,
			code: "INVALID_JSON",
			message: "No se pudo leer el envío.",
		};
	}

	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}

	const raw = new TextDecoder().decode(merged);
	try {
		return { ok: true, data: JSON.parse(raw) };
	} catch {
		return {
			ok: false,
			status: 400,
			code: "INVALID_JSON",
			message: "JSON inválido.",
		};
	}
}

async function syncToResend(
	email: string,
	segmentIds: string[],
	apiKey: string,
	fetcher: typeof fetch,
): Promise<boolean> {
	if (segmentIds.length === 0) return true;
	try {
		// Omit `unsubscribed` so existing contacts who unsubscribed are never re-subscribed.
		const res = await fetcher("https://api.resend.com/contacts", {
			method: "POST",
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				email,
				segments: segmentIds.map((id) => ({ id })),
			}),
		});
		return res.ok;
	} catch {
		return false;
	}
}

export interface LimaPostOutcome {
	status: number;
	headers?: Record<string, string>;
	body: Record<string, unknown>;
}

export async function handleLimaPost(
	request: Request,
	clientIp: string,
	env: LimaEnvConfig,
): Promise<LimaPostOutcome> {
	const now = env.now ? env.now() : Date.now();
	const urlOrigin = new URL(request.url).origin;

	if (!env.isDev) {
		const origin = request.headers.get("origin");
		const fetchSite = request.headers.get("sec-fetch-site");
		if (
			fetchSite === "cross-site" ||
			!isAllowedOrigin(origin, urlOrigin, env.allowedOrigins)
		) {
			return {
				status: 403,
				body: {
					ok: false,
					error: {
						code: "FORBIDDEN_ORIGIN",
						message: "Solicitud no permitida desde este origen.",
					},
				},
			};
		}
	}

	const contentType = request.headers.get("content-type") ?? "";
	if (!contentType.toLowerCase().includes("application/json")) {
		return {
			status: 415,
			body: {
				ok: false,
				error: {
					code: "UNSUPPORTED_MEDIA_TYPE",
					message: "El envío debe ser application/json.",
				},
			},
		};
	}

	const parsedBody = await readBoundedJson(request, LIMA_MAX_BODY_BYTES);
	if (!parsedBody.ok) {
		return {
			status: parsedBody.status,
			body: {
				ok: false,
				error: { code: parsedBody.code, message: parsedBody.message },
			},
		};
	}

	const rawObj =
		typeof parsedBody.data === "object" &&
		parsedBody.data !== null &&
		!Array.isArray(parsedBody.data)
			? (parsedBody.data as Record<string, unknown>)
			: null;

	const validation = validateLimaSubmission(parsedBody.data);
	if (validation.kind === "honeypot") {
		return {
			status: 200,
			body: { ok: true, shareSlug: "taste" },
		};
	}

	const effectiveSecret = env.secret || (env.isDev ? "lima-dev-secret" : "");
	if (!effectiveSecret) {
		return {
			status: 503,
			body: {
				ok: false,
				error: {
					code: "FORM_UNCONFIGURED",
					message: "El formulario no está configurado todavía.",
				},
			},
		};
	}

	let tokenNonce: string | null = null;
	if (env.secret || !env.isDev) {
		const tokenCheck = verifyLimaFormToken(
			rawObj?.formToken,
			effectiveSecret,
			now,
		);
		if (!tokenCheck.ok) {
			const msg =
				tokenCheck.code === "TOO_FAST"
					? "Espera un segundo antes de enviar."
					: tokenCheck.code === "TOKEN_EXPIRED"
						? "La sesión del formulario expiró. Recarga la página e intenta de nuevo."
						: "Envía el formulario directamente desde railly.dev/lima.";
			return {
				status: tokenCheck.code === "TOO_FAST" ? 429 : 403,
				body: {
					ok: false,
					error: { code: tokenCheck.code, message: msg },
				},
			};
		}
		tokenNonce = tokenCheck.nonce;
	}

	if (validation.kind === "error") {
		return {
			status: 400,
			body: {
				ok: false,
				error: { code: validation.code, message: validation.message },
			},
		};
	}

	if (!env.kv) {
		return {
			status: 503,
			body: {
				ok: false,
				error: {
					code: "STORAGE_UNCONFIGURED",
					message: "El almacenamiento temporal no está disponible.",
				},
			},
		};
	}

	const salt = deriveLimaSalt(effectiveSecret);
	const ipHash = sha256Hex(clientIp || "unknown", salt);
	const bucket15m = Math.floor(now / (15 * 60 * 1000));
	const utcDay = new Date(now).toISOString().slice(0, 10);

	const rl15Key = KEYS.rl15m(ipHash, bucket15m);
	const rlDayKey = KEYS.rlDay(ipHash, utcDay);
	const rlGlobalKey = KEYS.rlGlobal(utcDay);

	// Read-only pre-check: blocked IPs or exhausted daily caps do ZERO KV writes
	// and never burn the global daily quota for legitimate users.
	const [cur15m, curDay, curGlobal] = await Promise.all([
		env.kv.get<number>(rl15Key),
		env.kv.get<number>(rlDayKey),
		env.kv.get<number>(rlGlobalKey),
	]);

	if (toNonNegInt(cur15m) >= RATE_LIMIT_15M) {
		return {
			status: 429,
			headers: { "Retry-After": "900" },
			body: {
				ok: false,
				error: {
					code: "RATE_LIMITED",
					message: "Demasiados intentos seguidos. Prueba en unos minutos.",
				},
			},
		};
	}

	if (
		toNonNegInt(curDay) >= RATE_LIMIT_DAY ||
		toNonNegInt(curGlobal) >= GLOBAL_DAILY_CAP
	) {
		return {
			status: 429,
			headers: { "Retry-After": "3600" },
			body: {
				ok: false,
				error: {
					code: "DAILY_LIMIT_REACHED",
					message: "Se alcanzó el límite diario de envíos. Intenta mañana.",
				},
			},
		};
	}

	// Increment IP counters first; if IP exceeds limit here, abort BEFORE touching global cap.
	const [count15m, countDay] = await Promise.all([
		env.kv.incr(rl15Key),
		env.kv.incr(rlDayKey),
	]);
	await Promise.all([
		count15m === 1 ? env.kv.expire(rl15Key, 960) : Promise.resolve(),
		countDay === 1 ? env.kv.expire(rlDayKey, 90000) : Promise.resolve(),
	]);

	if (count15m > RATE_LIMIT_15M) {
		return {
			status: 429,
			headers: { "Retry-After": "900" },
			body: {
				ok: false,
				error: {
					code: "RATE_LIMITED",
					message: "Demasiados intentos seguidos. Prueba en unos minutos.",
				},
			},
		};
	}

	if (countDay > RATE_LIMIT_DAY) {
		return {
			status: 429,
			headers: { "Retry-After": "3600" },
			body: {
				ok: false,
				error: {
					code: "DAILY_LIMIT_REACHED",
					message: "Se alcanzó el límite diario de envíos. Intenta mañana.",
				},
			},
		};
	}

	// Consume single-use formToken nonce atomically to prevent token replay.
	if (tokenNonce) {
		const nonceClaim = await env.kv.set(KEYS.usedNonce(tokenNonce), 1, {
			nx: true,
			ex: 86400,
		});
		if (!nonceClaim) {
			return {
				status: 403,
				body: {
					ok: false,
					error: {
						code: "TOKEN_REPLAYED",
						message:
							"Este formulario ya se envió. Recarga la página si quieres volver a intentar.",
					},
				},
			};
		}
	}

	// Only charge the global daily quota after IP limit and nonce checks succeed.
	const countGlobal = await env.kv.incr(rlGlobalKey);
	if (countGlobal === 1) {
		await env.kv.expire(rlGlobalKey, 90000);
	}
	if (countGlobal > GLOBAL_DAILY_CAP) {
		return {
			status: 429,
			headers: { "Retry-After": "3600" },
			body: {
				ok: false,
				error: {
					code: "DAILY_LIMIT_REACHED",
					message: "Se alcanzó el límite diario de envíos. Intenta mañana.",
				},
			},
		};
	}

	const submission = validation.data;
	const emailHash = sha256Hex(submission.email, salt);
	const lockKey = KEYS.emailLock(emailHash);
	const locked = await env.kv.set(lockKey, 1, { nx: true, ex: 10 });
	if (!locked) {
		return {
			status: 429,
			headers: { "Retry-After": "5" },
			body: {
				ok: false,
				error: {
					code: "DUPLICATE_IN_FLIGHT",
					message: "Tu voto ya se está guardando. Espera unos segundos.",
				},
			},
		};
	}

	try {
		const voteKey = KEYS.vote(emailHash);
		const existing = await env.kv.get<StoredLimaVote>(voteKey);

		// Prevent unauthorized overwrite & email enumeration:
		// An existing email may only be edited by the session that holds its signed editToken.
		if (existing) {
			const canEdit = verifyLimaEditToken(
				rawObj?.editToken,
				emailHash,
				effectiveSecret,
				now,
			);
			if (!canEdit) {
				const tally = await getLimaTally(env.kv);
				return {
					status: 200,
					body: {
						ok: true,
						shareSlug: submission.pick,
						nextFormToken: signLimaFormToken(effectiveSecret, now),
						tally,
					},
				};
			}
		}

		const nowIso = new Date(now).toISOString();
		const segmentsToSync: string[] = [];
		if (!existing && env.limaSegmentId) {
			segmentsToSync.push(env.limaSegmentId);
		}
		if (
			submission.tasteOptIn &&
			(!existing || !existing.tasteOptIn) &&
			env.tasteSegmentId
		) {
			segmentsToSync.push(env.tasteSegmentId);
		}

		let resendSynced = existing?.resendSynced ?? false;
		if (segmentsToSync.length > 0) {
			if (env.resendApiKey) {
				const ok = await syncToResend(
					submission.email,
					segmentsToSync,
					env.resendApiKey,
					env.fetcher ?? fetch,
				);
				resendSynced = ok;
				if (!ok && env.kv.sadd) {
					await env.kv.sadd(
						KEYS.resendPending,
						JSON.stringify({ emailHash, segments: segmentsToSync }),
					);
				}
			} else if (env.kv.sadd) {
				resendSynced = false;
				await env.kv.sadd(
					KEYS.resendPending,
					JSON.stringify({ emailHash, segments: segmentsToSync }),
				);
			}
		}

		const nextVote: StoredLimaVote = {
			emailHash,
			email: submission.email,
			pick: submission.pick,
			alt: submission.alt,
			pickAgent: submission.pickAgent,
			src: submission.src,
			duration: submission.duration,
			priceRange: submission.priceRange,
			schedule: submission.schedule,
			why: submission.why,
			topic: submission.topic,
			whatsapp: submission.whatsapp,
			tasteOptIn: submission.tasteOptIn,
			resendSynced,
			createdAt: existing?.createdAt ?? nowIso,
			updatedAt: nowIso,
		};

		if (!existing) {
			// Atomic insert guard: if another request raced past the lock, do not double-count.
			const inserted = await env.kv.set(voteKey, nextVote, { nx: true });
			if (!inserted) {
				const tally = await getLimaTally(env.kv);
				return {
					status: 200,
					body: {
						ok: true,
						shareSlug: submission.pick,
						nextFormToken: signLimaFormToken(effectiveSecret, now),
						tally,
					},
				};
			}
		} else {
			await env.kv.set(voteKey, nextVote);
		}

		const ops: Promise<unknown>[] = [];
		if (!existing && env.kv.sadd) {
			ops.push(env.kv.sadd(KEYS.voters, emailHash));
		}

		const wasOverride = Boolean(
			existing?.src === "agent" &&
				existing.pickAgent &&
				existing.pickAgent !== existing.pick,
		);
		const isOverride = Boolean(
			nextVote.src === "agent" &&
				nextVote.pickAgent &&
				nextVote.pickAgent !== nextVote.pick,
		);

		if (!existing) {
			ops.push(env.kv.hincrby(KEYS.meta, "total", 1));
			ops.push(env.kv.hincrby(KEYS.humanTally, nextVote.pick, 1));
			ops.push(env.kv.hincrby(KEYS.durationTally, nextVote.duration, 1));
			ops.push(env.kv.hincrby(KEYS.priceTally, nextVote.priceRange, 1));
			ops.push(env.kv.hincrby(KEYS.scheduleTally, nextVote.schedule, 1));
			if (nextVote.src === "agent" && nextVote.pickAgent) {
				ops.push(env.kv.hincrby(KEYS.meta, "agentTotal", 1));
				ops.push(env.kv.hincrby(KEYS.agentTally, nextVote.pickAgent, 1));
				if (isOverride) {
					ops.push(env.kv.hincrby(KEYS.meta, "overrideTotal", 1));
				}
			}
		} else {
			if (existing.pick !== nextVote.pick) {
				ops.push(env.kv.hincrby(KEYS.humanTally, existing.pick, -1));
				ops.push(env.kv.hincrby(KEYS.humanTally, nextVote.pick, 1));
			}
			if (existing.duration !== nextVote.duration) {
				ops.push(env.kv.hincrby(KEYS.durationTally, existing.duration, -1));
				ops.push(env.kv.hincrby(KEYS.durationTally, nextVote.duration, 1));
			}
			if (existing.priceRange !== nextVote.priceRange) {
				ops.push(env.kv.hincrby(KEYS.priceTally, existing.priceRange, -1));
				ops.push(env.kv.hincrby(KEYS.priceTally, nextVote.priceRange, 1));
			}
			if (existing.schedule !== nextVote.schedule) {
				ops.push(env.kv.hincrby(KEYS.scheduleTally, existing.schedule, -1));
				ops.push(env.kv.hincrby(KEYS.scheduleTally, nextVote.schedule, 1));
			}

			const hadAgent = existing.src === "agent" && existing.pickAgent !== null;
			const hasAgent = nextVote.src === "agent" && nextVote.pickAgent !== null;

			if (hadAgent && !hasAgent && existing.pickAgent) {
				ops.push(env.kv.hincrby(KEYS.meta, "agentTotal", -1));
				ops.push(env.kv.hincrby(KEYS.agentTally, existing.pickAgent, -1));
			} else if (!hadAgent && hasAgent && nextVote.pickAgent) {
				ops.push(env.kv.hincrby(KEYS.meta, "agentTotal", 1));
				ops.push(env.kv.hincrby(KEYS.agentTally, nextVote.pickAgent, 1));
			} else if (
				hadAgent &&
				hasAgent &&
				existing.pickAgent &&
				nextVote.pickAgent &&
				existing.pickAgent !== nextVote.pickAgent
			) {
				ops.push(env.kv.hincrby(KEYS.agentTally, existing.pickAgent, -1));
				ops.push(env.kv.hincrby(KEYS.agentTally, nextVote.pickAgent, 1));
			}

			if (wasOverride && !isOverride) {
				ops.push(env.kv.hincrby(KEYS.meta, "overrideTotal", -1));
			} else if (!wasOverride && isOverride) {
				ops.push(env.kv.hincrby(KEYS.meta, "overrideTotal", 1));
			}
		}

		await Promise.all(ops);
		clearLimaTallyCache();

		const tally = await getLimaTally(env.kv);

		return {
			status: 200,
			body: {
				ok: true,
				shareSlug: nextVote.pick,
				editToken: signLimaEditToken(emailHash, effectiveSecret, now),
				nextFormToken: signLimaFormToken(effectiveSecret, now),
				tally,
			},
		};
	} finally {
		await env.kv.del(lockKey).catch(() => {});
	}
}
