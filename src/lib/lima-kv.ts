import { createClient } from "@vercel/kv";
import { createMemoryKv, type LimaKvClient } from "./lima-store";

let devKvSingleton: LimaKvClient | null = null;

export function resolveLimaKv(): LimaKvClient | null {
	const url = import.meta.env.KV_REST_API_URL || process.env.KV_REST_API_URL;
	const token =
		import.meta.env.KV_REST_API_TOKEN || process.env.KV_REST_API_TOKEN;
	if (url && token) {
		const client = createClient({ url, token });
		return {
			get: <T>(k: string) => client.get<T>(k),
			set: (k: string, v: unknown, opts?: { ex?: number; nx?: boolean }) => {
				if (opts?.nx && opts?.ex) {
					return client.set(k, v, { nx: true, ex: opts.ex });
				}
				if (opts?.nx) return client.set(k, v, { nx: true });
				if (opts?.ex) return client.set(k, v, { ex: opts.ex });
				return client.set(k, v);
			},
			del: (k: string) => client.del(k),
			incr: (k: string) => client.incr(k),
			expire: (k: string, s: number) => client.expire(k, s),
			hgetall: <T extends Record<string, unknown>>(k: string) =>
				client.hgetall<T>(k),
			hincrby: (k: string, f: string, inc: number) => client.hincrby(k, f, inc),
			sadd: (k: string, m: string) => client.sadd(k, m),
		};
	}
	if (import.meta.env.DEV) {
		if (!devKvSingleton) devKvSingleton = createMemoryKv();
		return devKvSingleton;
	}
	return null;
}

export function resolveLimaSecret(): string | undefined {
	return (
		import.meta.env.LIMA_FORM_SECRET ||
		process.env.LIMA_FORM_SECRET ||
		import.meta.env.DRAFT_SECRET ||
		process.env.DRAFT_SECRET
	);
}
