import {
	Tabs,
	TabsIndicator,
	TabsList,
	TabsPanel,
	TabsTab,
} from "@ui-sdk/react/tabs";
import type { ReactNode } from "react";

export type Deliverable = { title: string; detail: string; tag: string };

export type ReportPreview = {
	mentee: string;
	date: string;
	sections: string[];
};

const sectionInk = ["#4385BE", "#4385BE", "#879A39", "#DA702C", "#8B7EC8"];

function ReportArt({ preview }: { preview: ReportPreview }) {
	return (
		<div className="overflow-hidden rounded-[4px] border border-[var(--ed-line)] bg-background-2 shadow-[3px_3px_0_var(--ed-shadow)]">
			<div className="px-5 pt-4 pb-3">
				<div className="flex items-center gap-3">
					<img
						src="/favicon/favicon-32x32.png"
						alt=""
						className="size-7 rounded-full"
					/>
					<div className="flex items-baseline gap-2">
						<span className="text-sm font-semibold">Railly Hugo</span>
						<span className="font-serif text-[11px] italic text-foreground-3">
							Mentoring Report
						</span>
					</div>
				</div>
				<div className="mt-3 h-px bg-foreground" />
			</div>
			<div className="px-5 pb-4">
				<dl className="flex flex-wrap gap-x-5 gap-y-1 rounded-[3px] bg-foreground/5 p-3">
					{[
						["Mentee", preview.mentee],
						["Date", preview.date],
						["Length", "30 min"],
						["Coverage", "Full"],
					].map(([k, v]) => (
						<div key={k} className="flex items-baseline gap-1.5">
							<dt className="font-serif text-[9px] tracking-wider text-foreground-3 uppercase">
								{k}
							</dt>
							<dd className="text-xs font-medium">{v}</dd>
						</div>
					))}
				</dl>
				<ul className="mt-4 flex flex-wrap gap-3">
					{preview.sections.map((section, i) => (
						<li key={section} className="flex items-center gap-1.5">
							<span
								className="h-3 w-1 rounded-full"
								style={{ background: sectionInk[i], opacity: 1 - i * 0.15 }}
							/>
							<span className="text-[11px] font-medium">{section}</span>
						</li>
					))}
				</ul>
				<div className="mt-4 flex flex-col gap-1.5" aria-hidden="true">
					<span className="h-1.5 w-11/12 rounded-full bg-foreground/8" />
					<span className="h-1.5 w-9/12 rounded-full bg-foreground/8" />
					<span className="h-1.5 w-10/12 rounded-full bg-foreground/8" />
				</div>
			</div>
			<div className="flex items-center justify-between border-t border-[var(--ed-line)] px-5 py-2 text-[9px] text-foreground-3">
				<span>railly.dev · @raillyhugo · hi@railly.dev</span>
				<span>1 / 2</span>
			</div>
		</div>
	);
}

function StepsArt() {
	const steps: [string, number][] = [
		["Ship the first change this week", 86],
		["Rewrite the intro of your profile", 68],
		["Ask three people for feedback", 52],
	];
	return (
		<div
			className="ed-art flex flex-col gap-3 bg-background p-5"
			aria-hidden="true"
		>
			<span className="ed-label">Next steps</span>
			{steps.map(([label, w]) => (
				<div
					key={label}
					className="grid grid-cols-[18px_1fr] items-start gap-2.5"
				>
					<span className="mt-0.5 size-[18px] shrink-0 rounded-[3px] border border-[var(--ed-line-2)] bg-background-2 shadow-[2px_2px_0_var(--ed-shadow)]" />
					<span className="flex min-w-0 flex-col gap-1.5">
						<span className="text-[12.5px] leading-snug text-foreground-2">
							{label}
						</span>
						<span
							className="h-1.5 rounded-full bg-foreground/10"
							style={{ width: `${w}%` }}
						/>
					</span>
				</div>
			))}
		</div>
	);
}

function ResourcesArt() {
	const links: [string, string][] = [
		["Agent skills", "Docs"],
		["Design engineering", "Post"],
		["Crafter Station", "Community"],
	];
	return (
		<div
			className="ed-art flex flex-col gap-2 bg-background p-5"
			aria-hidden="true"
		>
			<span className="ed-label">Resources</span>
			{links.map(([name, note]) => (
				<div
					key={name}
					className="flex items-baseline gap-2 border-t border-[var(--ed-line)] pt-2 first:border-t-0 first:pt-0"
				>
					<span className="font-mono text-[11.5px] text-foreground">
						{name}
					</span>
					<span className="ed-label truncate">{note}</span>
				</div>
			))}
		</div>
	);
}

export function TakeHome({
	deliverables,
	preview,
	reportBlurb,
}: {
	deliverables: Deliverable[];
	preview: ReportPreview;
	reportBlurb: string;
}) {
	const art: Record<string, ReactNode> = {
		Report: <ReportArt preview={preview} />,
		"Next steps": <StepsArt />,
		Resources: <ResourcesArt />,
	};

	return (
		<Tabs
			defaultValue={deliverables[0]?.title}
			className="ed flex flex-col gap-5"
		>
			<div className="-mx-6 overflow-x-auto px-6 [scrollbar-width:none] sm:mx-0 sm:px-0">
				<TabsList
					aria-label="What you take home"
					className="relative flex w-max gap-1 border-b border-[var(--ed-line)] sm:w-full"
				>
					{deliverables.map((d) => (
						<TabsTab
							key={d.title}
							value={d.title}
							className="cursor-pointer px-2.5 pt-1 pb-2.5 font-mono text-[12px] whitespace-nowrap text-foreground-3 transition-colors data-selected:text-foreground hover:text-foreground"
						>
							{d.title}
						</TabsTab>
					))}
					<TabsIndicator className="absolute bottom-[-1px] left-(--active-tab-left) h-[2px] w-(--active-tab-width) bg-foreground transition-[left,width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] data-[activation-direction=none]:transition-none" />
				</TabsList>
			</div>
			{deliverables.map((d) => (
				<TabsPanel
					key={d.title}
					value={d.title}
					className="grid grid-cols-1 items-start gap-5 sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] sm:gap-7"
				>
					<div className="flex flex-col gap-2 pt-1">
						<span className="ed-label">{d.tag}</span>
						<h3 className="font-serif text-[24px] leading-tight font-normal tracking-[-0.01em]">
							{d.title}
						</h3>
						<p className="text-[14.5px] leading-relaxed text-foreground-2">
							{d.detail}
						</p>
						{d.title === "Report" ? (
							<p className="text-[13.5px] leading-relaxed text-foreground-3">
								{reportBlurb}
							</p>
						) : null}
					</div>
					<div className="ed-rise">{art[d.title]}</div>
				</TabsPanel>
			))}
		</Tabs>
	);
}
