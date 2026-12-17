import { describe, expect, test } from "bun:test";
import { getAgentMarkdown } from "./agent-content";
import { buildSchemaGraph } from "./schema";
import { contactEvent } from "./service-events";
import { inquiry, serviceForPath, serviceList, services } from "./services";

const actions = {
	mentoring: ["office-hours", "deep-session", "sprint"],
	advisory: ["review", "decision"],
	workshops: [
		"workshop",
		"bootcamp",
		"assessment",
		"implementation",
		"adoption",
		"custom",
	],
	partnerships: ["partnership"],
} as const;

describe("independent services", () => {
	test("each page has one intent, discoverable in Markdown and llms.txt", async () => {
		const { GET } = await import("../pages/llms.txt");
		const response = await GET({} as Parameters<typeof GET>[0]);
		const llms = await response.text();
		expect(new Set(serviceList.map((s) => s.title)).size).toBe(4);
		expect(new Set(serviceList.map((s) => s.description)).size).toBe(4);
		for (const s of serviceList) {
			expect(s.title.length).toBeLessThanOrEqual(60);
			expect(s.description.length).toBeWithin(120, 161);
			const page = getAgentMarkdown(s.path);
			expect(getAgentMarkdown(`${s.path}/`)).toBe(page);
			expect(page).toContain(s.terms);
			expect(page).toContain(s.proof.href);
			expect(page).toContain("mailto:hi@railly.dev");
			for (const index of [
				getAgentMarkdown("/"),
				getAgentMarkdown("/contact"),
				llms,
			]) {
				expect(index).toContain(`https://www.railly.dev${s.path}`);
			}
		}
		expect(getAgentMarkdown("/mentoring")).toContain("$59");
		expect(serviceForPath("/mentoring/report")).toBeUndefined();
	});

	test("teams can ask for a custom project without choosing a package", () => {
		const page = getAgentMarkdown("/workshops");
		for (const section of ["Learn", "Build", "Adopt", "Custom projects"]) {
			expect(page).toContain(`## ${section}`);
		}
		expect(page).toContain("Implementation sprint");
		expect(page).toContain("From $750");
		const draft = new URL(inquiry("custom")).searchParams;
		expect(draft.get("subject")).toContain("custom AI project");
		expect(draft.get("body")).toContain("What would a good result look like");
	});

	test("services belong to the canonical person and not to their employer", () => {
		for (const s of serviceList) {
			const url = `https://www.railly.dev${s.path}`;
			const graph = buildSchemaGraph({
				title: s.title,
				description: s.description,
				canonicalURL: new URL(url),
				socialImageURL: new URL(`${url}.png`),
				article: false,
			}) as { "@graph": Record<string, unknown>[] };
			const nodes = graph["@graph"];
			expect(nodes.filter((n) => n["@type"] === "Service")).toHaveLength(1);
			expect(nodes.find((n) => n["@type"] === "Service")).toMatchObject({
				url,
				provider: { "@id": "https://www.railly.dev/#person" },
			});
			expect(nodes.find((n) => n["@type"] === "WebPage")).toMatchObject({
				mainEntity: { "@id": `${url}#service` },
			});
		}
	});

	test("distinct email drafts map to bounded CTA events, never lead or sale events", () => {
		const subjects = new Set();
		for (const key of Object.keys(actions) as (keyof typeof actions)[]) {
			const { path } = services[key];
			for (const action of actions[key]) {
				const link = new URL(inquiry(action));
				expect(link.protocol).toBe("mailto:");
				expect(link.pathname).toBe("hi@railly.dev");
				expect(link.searchParams.get("body")).toContain("Hi Railly,");
				subjects.add(link.searchParams.get("subject"));
				expect(contactEvent(`${path}/`, action)).toEqual({
					name: "service_contact",
					data: { page: path, action },
				});
			}
			expect(contactEvent(path, "copy")?.data).toEqual({
				page: path,
				action: "copy",
			});
			expect(contactEvent(path, "someone@example.org")).toBeNull();
		}
		expect(subjects.size).toBe(Object.values(actions).flat().length);
		expect(contactEvent("/advisory", "custom")).toBeNull();
		expect(contactEvent("/advisory", "sprint")).toBeNull();
		expect(contactEvent("/advisory?email=example", "review")).toBeNull();
		expect(contactEvent("/mentoring/report", "copy")).toBeNull();
	});
});
