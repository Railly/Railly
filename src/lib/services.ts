import { calLinks } from "@/config/booking";
import { siteConfig } from "@/config/site";

export const customProject =
	"You don’t need to pick a package. We can combine training, a pilot in your existing tools and follow-up sessions. We’ll agree on what to build, who will maintain it, the timeline and the cost before we start.";

export const teamTracks = [
	{
		id: "learn",
		title: "Learn",
		outcome: "Practice on a real task",
		formats: [
			{
				action: "workshop",
				name: "Team workshop",
				cta: "Plan a workshop",
				duration: "90 minutes",
				price: "From $750",
				detail:
					"Bring a task your team repeats. We’ll write a brief for an AI agent, run it on two examples and leave with a checklist for reviewing the result.",
			},
			{
				action: "bootcamp",
				name: "Hands-on bootcamp",
				cta: "Plan a bootcamp",
				duration: "4 hours",
				price: "$1,500",
				detail:
					"Teammates work in pairs on their own examples. They swap instructions and try each other’s workflows without coaching, then fix the steps that caused confusion.",
			},
		],
	},
	{
		id: "build",
		title: "Build",
		outcome: "Put one workflow into practice",
		formats: [
			{
				action: "assessment",
				name: "AI readiness assessment",
				cta: "Request an assessment",
				duration: "90 minutes + written assessment",
				price: "$500",
				detail:
					"Not sure where to start? We’ll map a week of work, compare the time and risk involved in each task, and choose a first pilot with a measurable goal.",
			},
			{
				action: "implementation",
				name: "Implementation sprint",
				cta: "Discuss a sprint",
				duration: "2 weeks · one workflow",
				price: "$3,000–5,000",
				detail:
					"I work alongside your team in the tools you already use. We build and test one workflow, compare it with the old process and leave the code, checks and handoff guide with the person who’ll maintain it.",
			},
		],
	},
	{
		id: "adopt",
		title: "Adopt",
		outcome: "Keep improving after launch",
		formats: [
			{
				action: "adoption",
				name: "Ongoing AI advisory",
				cta: "Discuss ongoing support",
				duration: "4–6 hours per month",
				price: "$1,500–2,500/mo",
				detail:
					"We review real runs with the people doing the work. We track time saved, errors and rework, then update the instructions and checks together. Your team owns the process.",
			},
		],
	},
] as const;

export const services = {
	mentoring: {
		path: "/mentoring",
		label: "Mentoring",
		heading: "1:1 developer mentoring",
		title: "1:1 Developer Mentoring in English or Spanish | Railly Hugo",
		description:
			"Work with Railly Hugo on your developer portfolio, remote career or coding agent workflow. Choose free office hours or a 30-minute Focus session.",
		intro:
			"Bring a project, a portfolio or a career decision. We’ll work on it together and pick one change you can make this week. I mentor developers in English and Spanish, including those looking for their first remote role from Latin America.",
		summary: "Work on your career, portfolio or coding workflow.",
		terms:
			"Free 20-minute office hours for students, career changers and Crafter Station members, with limited slots. A 30-minute Focus session is $69, or $49 in Latin America and Africa, and includes a personalized written report.",
		booking: {
			request: `Request a 30-minute Focus session at [cal.com/railly/mentoring](${calLinks.mentoring}); the regional price uses [cal.com/railly/mentoring-regional](${calLinks.mentoringRegional}). Every request is reviewed before the time is confirmed, and payment is arranged after that review. Requesting a slot charges nothing and takes no card.`,
			officeHours: `Free office hours: [cal.com/railly/office-hours](${calLinks.officeHours}).`,
		},
		proof: {
			label: "Questions developers bring to mentoring",
			href: "/blog/what-4-developers-asked-me",
		},
	},
	advisory: {
		path: "/advisory",
		label: "Advisory",
		heading: "Developer tool reviews",
		title: "Developer Experience Reviews for APIs & CLIs | Railly Hugo",
		description:
			"See where a developer gets stuck using your API, SDK or CLI. Railly Hugo tests one task, walks through it with your team and sends a prioritized report.",
		intro:
			"Give me the task you want a new developer to finish. I’ll try it using only your docs before we meet. Then we’ll look at where I hesitated, what I had to guess and which change to ship first.",
		summary: "Find out where developers get stuck in your tool.",
		terms:
			"A $450 private review covers one task in two hours: 30 minutes on my own, 60 with your team and 30 to retest and write. You get a one-page report within two business days of the call. A $200 decision call is discussion only, with no product testing or report.",
		proof: {
			label: "How I built and distributed Petdex",
			href: "/work/petdex",
		},
	},
	workshops: {
		path: "/workshops",
		label: "Workshops",
		heading: "I help teams put AI to work.",
		title: "AI Workshops & Implementation for Teams | Railly Hugo",
		description:
			"Train your team to use AI at work. Railly Hugo runs hands-on workshops, builds custom workflows with your employees and helps measure what improves.",
		intro:
			"Already paying for AI tools? Bring a task that still takes your team too long. I’ll show your team how to use AI for it, build a workflow with them or help them improve one they already use.",
		summary: "Train your team or build a custom AI workflow.",
		terms: [
			...teamTracks.map(({ title, outcome, formats }) => {
				const options = formats.map(
					({ name, duration, price, detail }) =>
						`- ${name} (${duration}, ${price}): ${detail}`,
				);
				return `## ${title}: ${outcome}\n\n${options.join("\n")}`;
			}),
			`## Custom projects\n\n${customProject}`,
		].join("\n\n"),
		proof: {
			label: "Agent Hacking: workshops in Spanish",
			href: "https://agenthacking.dev",
		},
	},
	partnerships: {
		path: "/partnerships",
		label: "Partnerships",
		heading: "Technical partnerships",
		title: "Developer Tool Demos & Technical Partnerships | Railly Hugo",
		description:
			"Partner with Railly Hugo on a working example, open source integration or technical walkthrough in English or Spanish. See sample work and pitch a project.",
		intro:
			"Show me what a developer should be able to build with your tool. I work with developer relations and product teams on examples people can run, change and use in their own projects.",
		summary: "Commission a technical demo or open source example.",
		terms:
			"I quote each project after we agree on the deliverable, usage rights and timeline. I disclose paid work. A fee never buys a positive opinion, a post or access to a community.",
		proof: {
			label: "How I ran DevDay Exchange in Lima",
			href: "/blog/devday-exchange-lima",
		},
	},
} as const;

export type Service = (typeof services)[keyof typeof services];
export const serviceList = Object.values(services);

export function serviceForPath(path: string) {
	return serviceList.find((s) => s.path === path.replace(/\/$/, ""));
}

const inquiries = {
	review: [
		"Advisory: developer tool review",
		"Public product or documentation link",
		"One task for a new developer",
		"What should success look like?",
	],
	decision: [
		"Advisory: decision call",
		"What decision is your team making?",
		"Options under consideration",
		"When do you need to decide?",
	],
	workshop: [
		"Workshops: team session",
		"Team roles and size",
		"One task you repeat",
		"Preferred language, dates and time zone",
	],
	bootcamp: [
		"Workshops: hands-on bootcamp",
		"Who will attend and what tools do they use?",
		"What should they be able to do on their own?",
		"Preferred language, dates and time zone",
	],
	assessment: [
		"Workshops: AI readiness assessment",
		"Which teams and AI tools are involved?",
		"Where does work slow down today?",
		"What would make a pilot worthwhile?",
	],
	implementation: [
		"Workshops: implementation sprint",
		"What workflow should we build together?",
		"Which tools and constraints should we plan for?",
		"Who will own the workflow and how will they measure success?",
	],
	adoption: [
		"Workshops: ongoing AI advisory",
		"What workflow is already running?",
		"Where does the team still need help?",
		"How do you measure quality and time today?",
	],
	custom: [
		"Workshops: custom AI project",
		"How does your team handle this task today?",
		"Which tools do you use and what constraints matter?",
		"What would a good result look like, and by when?",
	],
	partnership: [
		"Partnerships: technical project",
		"Product link and intended audience",
		"What should a developer be able to build?",
		"Timeline and budget range",
	],
} as const;

export type Inquiry = keyof typeof inquiries | "office-hours" | "focus-session";

export const BOOKING_URL = calLinks.intro;

const mentoringBooking = {
	"office-hours": calLinks.officeHours,
	"focus-session": calLinks.mentoring,
} as const;

export function inquiry(action: Inquiry, base?: string) {
	if (action === "office-hours" || action === "focus-session") {
		return base ?? mentoringBooking[action];
	}
	const [subject, ...questions] = inquiries[action];
	const notes = `${subject}\n\n${questions.join("\n")}`;
	return `${base ?? BOOKING_URL}?${new URLSearchParams({ notes }).toString()}`;
}

export const serviceLinks = serviceList
	.map((s) => `- [${s.label}](${siteConfig.url}${s.path}): ${s.summary}`)
	.join("\n");

export function serviceMarkdown(service: Service) {
	const link = new URL(service.proof.href, siteConfig.url);
	const booking =
		"booking" in service
			? `${service.booking.request}\n\n${service.booking.officeHours}`
			: `Start with a 20-minute call at [cal.com/railly/20min](${BOOKING_URL}).`;
	return `# ${service.heading} | Railly Hugo

${service.intro}

${service.terms}

Available in English and Spanish. Prices in USD. ${booking} Or email [${siteConfig.email}](mailto:${siteConfig.email}) with the subject “${service.label}”. This is independent work, not an offer from my employer.

- [${service.proof.label}](${link})
- [Details and next steps](${siteConfig.url}${service.path})
- [Other ways to work together](${siteConfig.url}/contact)
`;
}
