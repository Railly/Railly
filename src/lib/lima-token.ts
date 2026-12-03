import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { LIMA_MIN_SUBMIT_MS, LIMA_TOKEN_TTL_MS } from "./lima-workshop";

export const LIMA_EDIT_TOKEN_TTL_MS = 60 * 60 * 1000;

const signScoped = (scope: string, body: string, secret: string) =>
	createHmac("sha256", secret)
		.update(`lima:${scope}:${body}`)
		.digest("base64url");

export function deriveLimaSalt(secret: string): string {
	return signScoped("identity-salt", "v1", secret);
}

export function signLimaFormToken(
	secret: string,
	now = Date.now(),
	nonce = randomBytes(12).toString("base64url"),
): string {
	const body = `${now}.${nonce}`;
	return `${body}.${signScoped("form-token", body, secret)}`;
}

export type TokenCheckResult =
	| { ok: true; nonce: string }
	| { ok: false; code: "INVALID_TOKEN" | "TOO_FAST" | "TOKEN_EXPIRED" };

export function verifyLimaFormToken(
	token: unknown,
	secret: string,
	now = Date.now(),
): TokenCheckResult {
	if (typeof token !== "string") return { ok: false, code: "INVALID_TOKEN" };
	const parts = token.split(".");
	if (parts.length !== 3) return { ok: false, code: "INVALID_TOKEN" };
	const [ts, nonce, mac] = parts;
	if (!/^\d{10,16}$/.test(ts) || !/^[A-Za-z0-9_-]{8,32}$/.test(nonce) || !mac) {
		return { ok: false, code: "INVALID_TOKEN" };
	}

	const expected = Buffer.from(
		signScoped("form-token", `${ts}.${nonce}`, secret),
	);
	const got = Buffer.from(mac);
	if (expected.length !== got.length || !timingSafeEqual(expected, got)) {
		return { ok: false, code: "INVALID_TOKEN" };
	}

	const issuedAt = Number(ts);
	const age = now - issuedAt;
	if (age < LIMA_MIN_SUBMIT_MS) {
		return { ok: false, code: "TOO_FAST" };
	}
	if (age > LIMA_TOKEN_TTL_MS) {
		return { ok: false, code: "TOKEN_EXPIRED" };
	}

	return { ok: true, nonce };
}

export function signLimaEditToken(
	emailHash: string,
	secret: string,
	now = Date.now(),
): string {
	const body = `${emailHash}.${now}`;
	return `${body}.${signScoped("edit-token", body, secret)}`;
}

export function verifyLimaEditToken(
	token: unknown,
	expectedEmailHash: string,
	secret: string,
	now = Date.now(),
): boolean {
	if (typeof token !== "string") return false;
	const parts = token.split(".");
	if (parts.length !== 3) return false;
	const [hash, ts, mac] = parts;
	if (hash !== expectedEmailHash || !/^\d{10,16}$/.test(ts) || !mac) {
		return false;
	}

	const expected = Buffer.from(
		signScoped("edit-token", `${hash}.${ts}`, secret),
	);
	const got = Buffer.from(mac);
	if (expected.length !== got.length || !timingSafeEqual(expected, got)) {
		return false;
	}

	const age = now - Number(ts);
	return age >= 0 && age <= LIMA_EDIT_TOKEN_TTL_MS;
}
