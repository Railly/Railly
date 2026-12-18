export const calLinks = {
	intro: "https://cal.com/railly/20min",
	mentoring: "https://cal.com/railly/mentoring",
	mentoringRegional: "https://cal.com/railly/mentoring-regional",
	officeHours: "https://cal.com/railly/office-hours",
} as const;

export type CalLink = keyof typeof calLinks;
