import { describe, expect, it } from "bun:test";
import { signLimaFormToken, verifyLimaFormToken } from "./lima-token";
import {
	buildAgentPrompt,
	buildLimaMarkdown,
	LIMA_MIN_SUBMIT_MS,
	LIMA_TOKEN_TTL_MS,
	LIMA_TOPIC_MAX,
	LIMA_WHY_MAX,
	parseLimaEmail,
	parseLimaFragment,
	parseWhatsapp,
	sanitizeFreeText,
	validateLimaSubmission,
} from "./lima-workshop";

describe("parseLimaFragment", () => {
	it("parses valid v=1 agent fragment", () => {
		const res = parseLimaFragment(
			"#v=1&pick=harness&alt=taste&why=Usa%20Claude%20Code%20sin%20skills",
		);
		expect(res).toEqual({
			pick: "harness",
			alt: "taste",
			why: "Usa Claude Code sin skills",
			topic: "",
		});
	});

	it("rejects unknown versions, missing pick, and invalid slugs", () => {
		expect(parseLimaFragment("#v=2&pick=taste")).toBeNull();
		expect(parseLimaFragment("#v=1&pick=foo")).toBeNull();
		expect(parseLimaFragment("#")).toBeNull();
		expect(parseLimaFragment("")).toBeNull();
	});

	it("drops alt when equal to pick and strips HTML, URLs, and emails from why", () => {
		const res = parseLimaFragment(
			"#v=1&pick=taste&alt=taste&why=%3Cscript%3Ealert(1)%3C%2Fscript%3E%20https%3A%2F%2Fevil.com%20a%40b.com%20UI%20limpia",
		);
		expect(res?.alt).toBeNull();
		expect(res?.why).not.toContain("<");
		expect(res?.why).not.toContain(">");
		expect(res?.why).not.toContain("https://");
		expect(res?.why).not.toContain("a@b.com");
		expect(res?.why).toContain("UI limpia");
	});

	it("enforces topic only for custom pick and clamps lengths", () => {
		const longWhy = "x".repeat(500);
		const longTopic = "y".repeat(200);
		const custom = parseLimaFragment(
			`#v=1&pick=custom&topic=${longTopic}&why=${longWhy}`,
		);
		expect(custom?.topic.length).toBe(LIMA_TOPIC_MAX);
		expect(custom?.why.length).toBe(LIMA_WHY_MAX);

		const nonCustom = parseLimaFragment(
			`#v=1&pick=studio&topic=ignored&why=ok`,
		);
		expect(nonCustom?.topic).toBe("");
	});
});

describe("sanitizers and parsers", () => {
	it("validates emails cleanly", () => {
		expect(parseLimaEmail("  Railly@Example.COM ")).toBe("railly@example.com");
		expect(parseLimaEmail("bad@")).toBeNull();
		expect(parseLimaEmail("a..b@foo..com")).toBeNull();
		expect(parseLimaEmail("a\nb@example.com")).toBeNull();
	});

	it("validates whatsapp numbers strictly", () => {
		expect(parseWhatsapp("+51 999 888 777")).toBe("+51999888777");
		expect(parseWhatsapp("999888777")).toBe("999888777");
		expect(parseWhatsapp("")).toBeNull();
		expect(parseWhatsapp("call me maybe")).toBeNull();
		expect(parseWhatsapp("123")).toBeNull();
	});

	it("strips control characters and URLs from free text", () => {
		expect(sanitizeFreeText("hola\n\t<b>mundo</b> www.spam.pe fin", 100)).toBe(
			"hola bmundo/b fin",
		);
	});
});

describe("validateLimaSubmission", () => {
	const baseValid = {
		email: "dev@lima.pe",
		pick: "harness",
		alt: "taste",
		pickAgent: "harness",
		src: "agent",
		duration: "3h",
		priceRange: "s150-190",
		schedule: "sat-am",
		why: "Quiero ordenar mis skills",
		topic: "",
		whatsapp: "+51 999 111 222",
		tasteOptIn: true,
		website: "",
	};

	it("accepts a valid submission", () => {
		const out = validateLimaSubmission(baseValid);
		expect(out.kind).toBe("ok");
		if (out.kind === "ok") {
			expect(out.data.email).toBe("dev@lima.pe");
			expect(out.data.whatsapp).toBe("+51999111222");
			expect(out.data.tasteOptIn).toBe(true);
		}
	});

	it("short-circuits when honeypot is filled", () => {
		const out = validateLimaSubmission({
			...baseValid,
			website: "https://bot.io",
		});
		expect(out.kind).toBe("honeypot");
	});

	it("rejects invalid slugs, equal alt, missing custom topic, and unknown src", () => {
		expect(validateLimaSubmission({ ...baseValid, pick: "foo" }).kind).toBe(
			"error",
		);
		expect(validateLimaSubmission({ ...baseValid, alt: "harness" }).kind).toBe(
			"error",
		);
		expect(validateLimaSubmission({ ...baseValid, src: "cli" }).kind).toBe(
			"error",
		);
		expect(
			validateLimaSubmission({ ...baseValid, pick: "custom", topic: "ab" })
				.kind,
		).toBe("error");
		expect(
			validateLimaSubmission({ ...baseValid, src: "agent", pickAgent: null })
				.kind,
		).toBe("error");
	});
});

describe("form token signing", () => {
	it("accepts valid token after minimum delay and rejects fast/expired/forged tokens", () => {
		const secret = "test-secret-123";
		const issued = 1_700_000_000_000;
		const token = signLimaFormToken(secret, issued);

		expect(verifyLimaFormToken(token, secret, issued + 500)).toEqual({
			ok: false,
			code: "TOO_FAST",
		});
		const checked = verifyLimaFormToken(
			token,
			secret,
			issued + LIMA_MIN_SUBMIT_MS + 10,
		);
		expect(checked.ok).toBe(true);
		expect(
			verifyLimaFormToken(token, secret, issued + LIMA_TOKEN_TTL_MS + 1),
		).toEqual({ ok: false, code: "TOKEN_EXPIRED" });
		expect(verifyLimaFormToken(`${token}x`, secret, issued + 5000)).toEqual({
			ok: false,
			code: "INVALID_TOKEN",
		});
	});
});

describe("generated agent prompt and /lima.md", () => {
	it("keeps prompt and markdown aligned on all 4 topics and safety guardrails", () => {
		const prompt = buildAgentPrompt();
		const md = buildLimaMarkdown();
		for (const slug of ["taste", "harness", "studio", "reverse"]) {
			expect(prompt).toContain(slug);
			expect(md).toContain(`\`${slug}\``);
		}
		expect(prompt).toContain("pick=none");
		expect(prompt).toContain("No leas .env");
		expect(md).toContain("read_only: true");
		expect(md).toContain("No favorezcas `harness`");
	});
});
