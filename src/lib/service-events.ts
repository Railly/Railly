const actions = {
	"/mentoring": ["office-hours", "deep-session", "sprint"],
	"/advisory": ["review", "decision"],
	"/workshops": [
		"workshop",
		"bootcamp",
		"assessment",
		"implementation",
		"adoption",
		"custom",
	],
	"/partnerships": ["partnership"],
};

export function contactEvent(pathname: string, action: string) {
	const page = pathname.replace(/\/$/, "");
	if (!Object.hasOwn(actions, page)) return null;
	if (
		action !== "copy" &&
		!actions[page as keyof typeof actions].includes(action)
	)
		return null;
	return { name: "service_contact", data: { page, action } };
}

export function recordContact(action: string) {
	const event = contactEvent(window.location.pathname, action);
	if (!event) return;
	const analytics = (
		window as Window & {
			va?: (
				type: "event",
				event: NonNullable<ReturnType<typeof contactEvent>>,
			) => void;
		}
	).va;
	analytics?.("event", event);
}
