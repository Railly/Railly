import { beforeEach, describe, expect, it } from "bun:test";
import {
	clearLimaTallyCache,
	createMemoryKv,
	GLOBAL_DAILY_CAP,
	getCachedLimaTally,
	getLimaTally,
	handleLimaPost,
	RATE_LIMIT_15M,
	type StoredLimaVote,
} from "./lima-store";
import { signLimaFormToken } from "./lima-token";
import { LIMA_AGENT_THRESHOLD, LIMA_PUBLIC_THRESHOLD } from "./lima-workshop";

const SECRET = "unit-test-secret";
const ORIGIN = "https://www.railly.dev";

beforeEach(() => {
	clearLimaTallyCache();
});

function makeReq(
	body: unknown,
	opts: { origin?: string | null; contentType?: string; rawBody?: string } = {},
) {
	const headers = new Headers();
	if (opts.origin !== null) {
		headers.set("origin", opts.origin ?? ORIGIN);
	}
	headers.set("content-type", opts.contentType ?? "application/json");
	return new Request(`${ORIGIN}/api/lima`, {
		method: "POST",
		headers,
		body: opts.rawBody ?? JSON.stringify(body),
	});
}

function validPayload(
	overrides: Record<string, unknown> = {},
	issuedAt = 1_700_000_000_000,
) {
	return {
		formToken: signLimaFormToken(SECRET, issuedAt),
		email: "ana@lima.pe",
		pick: "taste",
		alt: "harness",
		pickAgent: null,
		src: "manual",
		duration: "3h",
		priceRange: "s150-190",
		schedule: "sat-am",
		why: "Mejorar mi landing",
		topic: "",
		whatsapp: "+51 999 888 777",
		tasteOptIn: false,
		website: "",
		...overrides,
	};
}

describe("handleLimaPost security & tally invariants", () => {
	it("rejects cross-origin, missing origin, wrong content-type, and oversized bodies in prod", async () => {
		const kv = createMemoryKv();
		const now = () => 1_700_000_005_000;

		const cross = await handleLimaPost(
			makeReq(validPayload(), { origin: "https://evil.com" }),
			"1.2.3.4",
			{ kv, secret: SECRET, isDev: false, now },
		);
		expect(cross.status).toBe(403);

		const noOrigin = await handleLimaPost(
			makeReq(validPayload(), { origin: null }),
			"1.2.3.4",
			{ kv, secret: SECRET, isDev: false, now },
		);
		expect(noOrigin.status).toBe(403);

		const wrongCt = await handleLimaPost(
			makeReq(validPayload(), { contentType: "text/plain" }),
			"1.2.3.4",
			{ kv, secret: SECRET, isDev: false, now },
		);
		expect(wrongCt.status).toBe(415);

		const huge = await handleLimaPost(
			makeReq(null, { rawBody: JSON.stringify({ why: "a".repeat(5000) }) }),
			"1.2.3.4",
			{ kv, secret: SECRET, isDev: false, now },
		);
		expect(huge.status).toBe(413);
	});

	it("rejects forged, too-fast, or replayed formTokens and silently drops honeypot", async () => {
		const kv = createMemoryKv();
		const issued = 1_700_000_000_000;

		const fast = await handleLimaPost(
			makeReq(validPayload({}, issued)),
			"1.2.3.4",
			{ kv, secret: SECRET, isDev: false, now: () => issued + 400 },
		);
		expect(fast.status).toBe(429);

		const forged = await handleLimaPost(
			makeReq(validPayload({ formToken: "bad.nonce.token" })),
			"1.2.3.4",
			{ kv, secret: SECRET, isDev: false, now: () => issued + 5000 },
		);
		expect(forged.status).toBe(403);

		const reusedToken = signLimaFormToken(SECRET, issued);
		const first = await handleLimaPost(
			makeReq(validPayload({ formToken: reusedToken, email: "a@lima.pe" })),
			"1.2.3.4",
			{ kv, secret: SECRET, isDev: false, now: () => issued + 5000 },
		);
		expect(first.status).toBe(200);

		const replay = await handleLimaPost(
			makeReq(validPayload({ formToken: reusedToken, email: "b@lima.pe" })),
			"5.6.7.8",
			{ kv, secret: SECRET, isDev: false, now: () => issued + 6000 },
		);
		expect(replay.status).toBe(403);
		expect((replay.body.error as { code?: string }).code).toBe(
			"TOKEN_REPLAYED",
		);

		const bot = await handleLimaPost(
			makeReq(validPayload({ website: "http://spam.tld" })),
			"1.2.3.4",
			{ kv, secret: SECRET, isDev: false, now: () => issued + 7000 },
		);
		expect(bot.status).toBe(200);
		expect((await getLimaTally(kv)).total).toBe(1);
	});

	it("P1 regression: blocked IP flooding never exhausts the global daily quota", async () => {
		const kv = createMemoryKv();
		const issued = 1_700_000_000_000;
		const utcDay = new Date(issued + 5000).toISOString().slice(0, 10);

		for (let i = 0; i < RATE_LIMIT_15M; i++) {
			const res = await handleLimaPost(
				makeReq(validPayload({ email: `u${i}@lima.pe` }, issued)),
				"9.9.9.9",
				{
					kv,
					secret: SECRET,
					isDev: false,
					now: () => issued + 5000 + i * 100,
				},
			);
			expect(res.status).toBe(200);
		}

		// Flood 600 more times from the same blocked IP
		for (let i = 0; i < GLOBAL_DAILY_CAP + 100; i++) {
			const blocked = await handleLimaPost(
				makeReq(validPayload({ email: `spam${i}@lima.pe` }, issued)),
				"9.9.9.9",
				{ kv, secret: SECRET, isDev: false, now: () => issued + 9000 },
			);
			expect(blocked.status).toBe(429);
		}

		// Global counter must still be exactly RATE_LIMIT_15M, and another IP succeeds
		const globalCount = await kv.get<number>(`lima:rl:global:${utcDay}`);
		expect(globalCount).toBe(RATE_LIMIT_15M);

		const legit = await handleLimaPost(
			makeReq(validPayload({ email: "legit@lima.pe" }, issued)),
			"8.8.4.4",
			{ kv, secret: SECRET, isDev: false, now: () => issued + 10_000 },
		);
		expect(legit.status).toBe(200);
	});

	it("P2 regression: blocks unauthorized overwrite & enumeration, allows owner self-edit, omits unsubscribed:false", async () => {
		const kv = createMemoryKv();
		const issued = 1_700_000_000_000;
		const resendCalls: Array<Record<string, unknown>> = [];
		const mockFetch = (async (
			_url: string | URL | Request,
			init?: RequestInit,
		) => {
			resendCalls.push(JSON.parse(String(init?.body)));
			return new Response(JSON.stringify({ id: "c_1" }), { status: 200 });
		}) as unknown as typeof fetch;

		const first = await handleLimaPost(
			makeReq(
				validPayload(
					{
						email: "  Ana@Lima.PE ",
						pick: "taste",
						src: "manual",
						tasteOptIn: false,
					},
					issued,
				),
			),
			"2.2.2.2",
			{
				kv,
				secret: SECRET,
				isDev: false,
				resendApiKey: "re_test",
				limaSegmentId: "seg_lima",
				tasteSegmentId: "seg_taste",
				fetcher: mockFetch,
				now: () => issued + 5000,
			},
		);
		expect(first.status).toBe(200);
		expect("updated" in first.body).toBe(false);
		expect(typeof first.body.editToken).toBe("string");
		expect(resendCalls).toHaveLength(1);
		expect(resendCalls[0]).toEqual({
			email: "ana@lima.pe",
			segments: [{ id: "seg_lima" }],
		});
		expect("unsubscribed" in (resendCalls[0] ?? {})).toBe(false);

		// Attacker tries to overwrite ana@lima.pe without editToken -> silent no-op, no Resend call
		const attacker = await handleLimaPost(
			makeReq(
				validPayload(
					{
						email: "ana@lima.pe",
						pick: "reverse",
						alt: "studio",
						whatsapp: "+51 000 000 000",
						tasteOptIn: true,
					},
					issued,
				),
			),
			"3.3.3.3",
			{
				kv,
				secret: SECRET,
				isDev: false,
				resendApiKey: "re_test",
				limaSegmentId: "seg_lima",
				tasteSegmentId: "seg_taste",
				fetcher: mockFetch,
				now: () => issued + 8000,
			},
		);
		expect(attacker.status).toBe(200);
		expect(attacker.body.editToken).toBeUndefined();
		expect(resendCalls).toHaveLength(1);
		expect(
			(await kv.hgetall<Record<string, number>>("lima:tally:human"))?.taste,
		).toBe(1);
		expect(
			(await kv.hgetall<Record<string, number>>("lima:tally:human"))?.reverse ??
				0,
		).toBe(0);

		// Real owner edits with valid editToken + fresh formToken
		const ownerEdit = await handleLimaPost(
			makeReq(
				validPayload(
					{
						formToken: first.body.nextFormToken,
						editToken: first.body.editToken,
						email: "ana@lima.pe",
						pick: "harness",
						alt: "taste",
						src: "agent",
						pickAgent: "studio",
						tasteOptIn: true,
					},
					issued,
				),
			),
			"2.2.2.2",
			{
				kv,
				secret: SECRET,
				isDev: false,
				resendApiKey: "re_test",
				limaSegmentId: "seg_lima",
				tasteSegmentId: "seg_taste",
				fetcher: mockFetch,
				now: () => issued + 12_000,
			},
		);
		expect(ownerEdit.status).toBe(200);
		expect(resendCalls).toHaveLength(2);
		expect(resendCalls[1]).toEqual({
			email: "ana@lima.pe",
			segments: [{ id: "seg_taste" }],
		});

		const tally = await getLimaTally(kv);
		expect(tally.total).toBe(1);
		expect(tally.publicUnlocked).toBe(false);
		expect(tally.remainingForPublicBoard).toBe(LIMA_PUBLIC_THRESHOLD - 1);
		expect(tally.human.taste).toBe(0);
		expect(tally.human.harness).toBe(0); // concealed until public threshold
		expect(
			(await kv.hgetall<Record<string, number>>("lima:tally:human"))?.taste,
		).toBe(0);
		expect(
			(await kv.hgetall<Record<string, number>>("lima:tally:human"))?.harness,
		).toBe(1);
		expect(tally.agentTotal).toBe(1);
		expect(tally.overrideTotal).toBe(1);
	});

	it("P5 regression: records resendSynced=false and queues pending sync when Resend fails", async () => {
		const kv = createMemoryKv();
		const pendingMembers: string[] = [];
		const origSadd = kv.sadd?.bind(kv);
		kv.sadd = async (k, m) => {
			if (k === "lima:resend:pending") pendingMembers.push(m);
			return origSadd ? origSadd(k, m) : 1;
		};
		const issued = 1_700_000_000_000;
		const failingFetch = (async () =>
			new Response("error", { status: 500 })) as unknown as typeof fetch;

		const res = await handleLimaPost(
			makeReq(validPayload({ email: "fail@lima.pe" }, issued)),
			"4.4.4.4",
			{
				kv,
				secret: SECRET,
				isDev: false,
				resendApiKey: "re_test",
				limaSegmentId: "seg_lima",
				fetcher: failingFetch,
				now: () => issued + 5000,
			},
		);
		expect(res.status).toBe(200);
		expect(pendingMembers).toHaveLength(1);
		expect(pendingMembers[0]).toContain("seg_lima");
	});

	it("P3 regression: concurrent lock prevents double-counting for the same email", async () => {
		const kv = createMemoryKv();
		const issued = 1_700_000_000_000;
		const originalGet = kv.get.bind(kv);
		let releaseFirst: (() => void) | null = null;
		let voteReads = 0;

		kv.get = async <T>(k: string): Promise<T | null> => {
			if (k.startsWith("lima:vote:") && voteReads === 0) {
				voteReads++;
				await new Promise<void>((resolve) => {
					releaseFirst = resolve;
				});
			}
			return originalGet<T>(k);
		};

		const p1 = handleLimaPost(
			makeReq(validPayload({ email: "race@lima.pe" }, issued)),
			"6.6.6.1",
			{ kv, secret: SECRET, isDev: false, now: () => issued + 5000 },
		);

		// Wait a tick so p1 acquires the lock
		await new Promise((r) => setTimeout(r, 10));

		const p2 = handleLimaPost(
			makeReq(validPayload({ email: "race@lima.pe" }, issued)),
			"6.6.6.2",
			{ kv, secret: SECRET, isDev: false, now: () => issued + 5000 },
		);

		const res2 = await p2;
		expect(res2.status).toBe(429);
		expect((res2.body.error as { code?: string }).code).toBe(
			"DUPLICATE_IN_FLIGHT",
		);

		releaseFirst?.();
		const res1 = await p1;
		expect(res1.status).toBe(200);

		const tally = await getLimaTally(kv);
		expect(tally.total).toBe(1);
		expect(tally.publicUnlocked).toBe(false);
		expect(
			(await kv.hgetall<Record<string, number>>("lima:tally:human"))?.taste,
		).toBe(1);
		const stored = await kv.get<StoredLimaVote>(
			`lima:vote:${String(res1.body.editToken).split(".")[0]}`,
		);
		expect(stored?.email).toBe("race@lima.pe");
	});

	it("unlocks the public board at 15 votes, agent board at 10 votes, and caches tally reads", async () => {
		const kv = createMemoryKv();
		const issued = 1_700_000_000_000;

		for (let i = 0; i < LIMA_PUBLIC_THRESHOLD; i++) {
			const isAgent = i < LIMA_AGENT_THRESHOLD;
			const override = isAgent && i < 3;
			const res = await handleLimaPost(
				makeReq(
					validPayload(
						{
							email: `voter${i}@lima.pe`,
							src: isAgent ? "agent" : "manual",
							pickAgent: isAgent ? "harness" : null,
							pick: override ? "taste" : "harness",
							alt: "studio",
						},
						issued,
					),
				),
				`10.0.0.${i}`,
				{
					kv,
					secret: SECRET,
					isDev: false,
					now: () => issued + 5000 + i * 1000,
				},
			);
			expect(res.status).toBe(200);
		}

		let reads = 0;
		const origHgetall = kv.hgetall.bind(kv);
		kv.hgetall = async <T extends Record<string, unknown>>(k: string) => {
			reads++;
			return origHgetall<T>(k);
		};

		const t1 = await getCachedLimaTally(kv, issued + 20_000);
		const t2 = await getCachedLimaTally(kv, issued + 25_000);
		expect(reads).toBe(3); // 3 hashes once, second call served from cache
		expect(t1.publicUnlocked).toBe(true);
		expect(t1.human.harness).toBe(12);
		expect(t1.human.taste).toBe(3);
		expect(t1.agentUnlocked).toBe(true);
		expect(t2.overrideRate).toBe(30);
	});
});
