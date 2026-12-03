import { useEffect, useId, useState } from "react";
import type { LimaTallySummary } from "@/lib/lima-store";
import {
	buildAgentPrompt,
	getPickMeta,
	LIMA_BRIEF_URL,
	LIMA_CANONICAL_URL,
	LIMA_DURATIONS,
	LIMA_PRICE_RANGES,
	LIMA_SCHEDULES,
	LIMA_TOPIC_MAX,
	LIMA_TOPICS,
	LIMA_WHY_MAX,
	type LimaCoreSlug,
	type LimaDuration,
	type LimaPickSlug,
	type LimaPriceRange,
	type LimaSchedule,
	type LimaSource,
	parseLimaFragment,
} from "@/lib/lima-workshop";
import LimaScoreboard from "./LimaScoreboard";

interface Props {
	formToken: string;
	initialTally: LimaTallySummary;
}

const AGENT_PROMPT = buildAgentPrompt();

const TOPIC_ACCENT: Record<LimaCoreSlug, string> = {
	taste: "#FF6B5C",
	harness: "#F59E0B",
	studio: "#34D399",
	reverse: "#38BDF8",
};

const PRICE_PILL: Record<LimaPriceRange, string> = {
	"s100-140": "S/ 100-140",
	"s150-190": "S/ 150-190 (~$50)",
	"s200-plus": "S/ 200+ (con skills)",
	"free-only": "Solo gratis",
};

const SCHEDULE_PILL: Record<LimaSchedule, string> = {
	"sat-am": "Sáb mañana",
	"sat-pm": "Sáb tarde",
	weeknight: "Noche L-V",
};

async function copyText(text: string): Promise<boolean> {
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text);
			return true;
		}
	} catch {
		// fall back below
	}
	try {
		const el = document.createElement("textarea");
		el.value = text;
		el.setAttribute("readonly", "");
		el.style.position = "fixed";
		el.style.opacity = "0";
		document.body.appendChild(el);
		el.select();
		const ok = document.execCommand("copy");
		document.body.removeChild(el);
		return ok;
	} catch {
		return false;
	}
}

export default function LimaSurvey({ formToken, initialTally }: Props) {
	const emailId = useId();
	const whatsappId = useId();
	const topicId = useId();
	const whyId = useId();

	const [pick, setPick] = useState<LimaPickSlug | null>(null);
	const [alt, setAlt] = useState<LimaCoreSlug | null>(null);
	const [pickAgent, setPickAgent] = useState<LimaPickSlug | null>(null);
	const [src, setSrc] = useState<LimaSource>("manual");
	const [why, setWhy] = useState("");
	const [showWhy, setShowWhy] = useState(false);
	const [topic, setTopic] = useState("");
	const [duration, setDuration] = useState<LimaDuration | null>("3h");
	const [priceRange, setPriceRange] = useState<LimaPriceRange | null>(null);
	const [schedule, setSchedule] = useState<LimaSchedule | null>(null);
	const [email, setEmail] = useState("");
	const [whatsapp, setWhatsapp] = useState("");
	const [tasteOptIn, setTasteOptIn] = useState(false);
	const [website, setWebsite] = useState("");

	const [currentFormToken, setCurrentFormToken] = useState(formToken);
	const [editToken, setEditToken] = useState<string | null>(null);
	const [copiedPrompt, setCopiedPrompt] = useState(false);
	const [showPrompt, setShowPrompt] = useState(false);
	const [copiedShare, setCopiedShare] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [submitted, setSubmitted] = useState<{
		shareSlug: LimaPickSlug;
	} | null>(null);
	const [tally, setTally] = useState<LimaTallySummary>(initialTally);

	useEffect(() => {
		const applyHash = () => {
			const parsed = parseLimaFragment(window.location.hash);
			if (!parsed) return;
			setPick(parsed.pick);
			setAlt(parsed.alt);
			setPickAgent(parsed.pick);
			setSrc("agent");
			if (parsed.why) {
				setWhy(parsed.why);
				setShowWhy(true);
			}
			if (parsed.topic) setTopic(parsed.topic);
			setSubmitted(null);
			window.history.replaceState(
				null,
				"",
				window.location.pathname + window.location.search,
			);
		};
		applyHash();
		window.addEventListener("hashchange", applyHash);
		return () => window.removeEventListener("hashchange", applyHash);
	}, []);

	const handleCopyPrompt = async () => {
		const ok = await copyText(AGENT_PROMPT);
		if (ok) {
			setCopiedPrompt(true);
			window.setTimeout(() => setCopiedPrompt(false), 2400);
		}
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setError(null);

		if (!pick) {
			setError("Elige uno de los temas arriba para votar.");
			return;
		}
		if (pick === "custom" && topic.trim().length < 3) {
			setError("Cuéntame en una frase qué tema propones.");
			return;
		}
		if (!duration) {
			setError("Elige una duración preferida.");
			return;
		}
		if (!priceRange) {
			setError("Elige un rango de precio.");
			return;
		}
		if (!schedule) {
			setError("Elige un horario en Lima.");
			return;
		}
		if (!email.trim()) {
			setError("Deja tu correo para guardar tu voto y avisarte.");
			return;
		}

		setSubmitting(true);
		try {
			const res = await fetch("/api/lima", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					formToken: currentFormToken,
					editToken,
					email: email.trim(),
					pick,
					alt: alt && alt !== pick ? alt : null,
					pickAgent: src === "agent" ? pickAgent : null,
					src,
					duration,
					priceRange,
					schedule,
					why: why.trim(),
					topic: pick === "custom" ? topic.trim() : "",
					whatsapp: whatsapp.trim(),
					tasteOptIn,
					website,
				}),
			});

			const data = (await res.json().catch(() => null)) as {
				ok?: boolean;
				shareSlug?: LimaPickSlug;
				editToken?: string;
				nextFormToken?: string;
				tally?: LimaTallySummary;
				error?: { message?: string };
			} | null;

			if (!res.ok || !data?.ok) {
				setError(
					data?.error?.message ||
						"No se pudo guardar tu voto. Intenta nuevamente.",
				);
				return;
			}

			if (data.nextFormToken) {
				setCurrentFormToken(data.nextFormToken);
			}
			if (data.editToken) {
				setEditToken(data.editToken);
			}
			if (data.tally) {
				setTally(data.tally);
			}
			setSubmitted({
				shareSlug: data.shareSlug ?? pick,
			});
		} catch {
			setError(
				"Error de red al enviar. Revisa tu conexión e intenta otra vez.",
			);
		} finally {
			setSubmitting(false);
		}
	};

	const shareMeta = submitted ? getPickMeta(submitted.shareSlug) : null;
	const shareUrl = submitted
		? `${LIMA_CANONICAL_URL}/r/${submitted.shareSlug}`
		: LIMA_CANONICAL_URL;

	const shareText = submitted
		? src === "agent" && pickAgent
			? `Mi agente analizó mi perfil y me recomendó "${shareMeta?.shortTitle}" para el workshop presencial de Railly Hugo en Lima (12 cupos). ¿A ti qué te tocaría?`
			: `Acabo de votar por "${shareMeta?.shortTitle}" para el workshop presencial de Railly Hugo y hack0.dev en Lima (12 cupos). Vota o pregúntale a tu agente:`
		: "";

	const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;
	const xHref = `https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`;

	const handleCopyShare = async () => {
		const ok = await copyText(shareUrl);
		if (ok) {
			setCopiedShare(true);
			window.setTimeout(() => setCopiedShare(false), 2400);
		}
	};

	const agentMeta = pickAgent ? getPickMeta(pickAgent) : null;
	const activeChipStyle = {
		borderColor: "#FF3D00",
		background: "rgba(255, 61, 0, 0.10)",
		color: "var(--color-foreground)",
	} as const;

	return (
		<div className="ed mt-9 flex flex-col gap-9">
			{submitted ? (
				<section
					aria-live="polite"
					className="ed-tile ed-rise flex flex-col gap-5 bg-[var(--ed-wash)] p-6"
				>
					<div className="flex flex-wrap items-baseline justify-between gap-2">
						<span className="ed-label">Voto registrado</span>
						<span className="ed-num">Lima · 12 cupos</span>
					</div>
					<div className="space-y-2">
						<h2 className="font-serif text-[26px] font-normal leading-tight text-foreground">
							{shareMeta?.title}
						</h2>
						<p className="text-[14.5px] leading-relaxed text-foreground-2">
							Quedaste en la lista prioritaria con{" "}
							<span className="font-mono text-[13px] text-foreground">
								{email.trim().toLowerCase()}
							</span>
							{tally.publicUnlocked
								? ". Si el tema que elegiste sale ganador, te aviso antes de abrir el registro público."
								: ` (voto #${tally.total}). Faltan ${tally.remainingForPublicBoard} ${tally.remainingForPublicBoard === 1 ? "voto" : "votos"} para destapar el marcador en vivo.`}
						</p>
					</div>

					<div className="flex flex-col gap-3 border-t border-[var(--ed-line)] pt-4">
						<p className="ed-label">
							Comparte tu veredicto y reta a alguien en Lima
						</p>
						<div className="flex flex-wrap gap-2.5">
							<a
								href={whatsappHref}
								target="_blank"
								rel="noopener noreferrer"
								className="ed-btn ed-btn-ink"
							>
								Compartir por WhatsApp
							</a>
							<a
								href={xHref}
								target="_blank"
								rel="noopener noreferrer"
								className="ed-btn"
							>
								Publicar en X
							</a>
							<button
								type="button"
								onClick={handleCopyShare}
								className="ed-btn"
							>
								{copiedShare ? "Link copiado" : "Copiar link"}
							</button>
						</div>
						<div className="flex flex-wrap items-center justify-between gap-2 pt-1">
							<a
								href={`/lima/r/${submitted.shareSlug}`}
								className="ed-label ed-link"
							>
								{shareUrl.replace("https://www.", "")}
							</a>
							<button
								type="button"
								onClick={() => setSubmitted(null)}
								className="ed-label ed-link cursor-pointer"
							>
								Editar mi voto
							</button>
						</div>
					</div>
				</section>
			) : (
				<form
					onSubmit={handleSubmit}
					className="flex flex-col gap-7"
					noValidate
				>
					{/* Honeypot */}
					<div className="sr-only" aria-hidden="true">
						<label htmlFor="lima-website">Website</label>
						<input
							id="lima-website"
							name="website"
							type="text"
							tabIndex={-1}
							autoComplete="off"
							value={website}
							onChange={(e) => setWebsite(e.target.value)}
						/>
					</div>

					{/* Step 1: Topic */}
					<section className="flex flex-col gap-3">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<div className="flex items-baseline gap-2.5">
								<span className="ed-num">01</span>
								<h2 className="font-serif text-[22px] font-normal leading-tight text-foreground">
									Elige el tema
								</h2>
							</div>
							<button
								type="button"
								aria-pressed={pick === "custom"}
								onClick={() => {
									setPick("custom");
									setError(null);
								}}
								className="ed-label ed-link cursor-pointer"
							>
								{pick === "custom" ? "Proponiendo otro tema" : "+ Otro tema"}
							</button>
						</div>

						{src === "agent" && agentMeta && (
							<output className="ed-tile ed-rise flex flex-wrap items-baseline justify-between gap-2 bg-[var(--ed-wash)] px-3.5 py-2.5 text-[13px]">
								<span className="font-medium text-foreground">
									Tu agente recomienda: {agentMeta.title}
								</span>
								<span className="ed-label">
									Sin enviar aún · puedes cambiarlo
								</span>
							</output>
						)}

						<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
							{LIMA_TOPICS.map((item) => {
								const selected = pick === item.slug;
								const isAgentPick = src === "agent" && pickAgent === item.slug;
								const accent = TOPIC_ACCENT[item.slug];
								return (
									<button
										key={item.slug}
										type="button"
										aria-pressed={selected}
										onClick={() => {
											setPick(item.slug);
											if (alt === item.slug) setAlt(null);
											setError(null);
										}}
										style={
											selected
												? {
														borderColor: accent,
														background: `color-mix(in oklab, ${accent} 10%, var(--color-background))`,
														boxShadow: `4px 4px 0 color-mix(in oklab, ${accent} 28%, transparent)`,
													}
												: undefined
										}
										className={`ed-tile flex cursor-pointer flex-col gap-1.5 px-3.5 py-3 text-left transition-[border-color,background-color,translate,box-shadow] duration-150 ${
											selected
												? "-translate-x-px -translate-y-px"
												: "bg-background hover:border-[var(--ed-line-2)]"
										}`}
									>
										<div className="flex items-center justify-between gap-2">
											<span className="inline-flex items-center gap-2">
												<span
													aria-hidden="true"
													className="h-2 w-2 rounded-full"
													style={{ backgroundColor: accent }}
												/>
												<span className="ed-num">{item.number}</span>
											</span>
											<div className="flex items-center gap-1.5">
												{isAgentPick && (
													<span className="rounded-[3px] border border-[var(--ed-line-2)] bg-background px-1.5 py-0.5 font-mono text-[10px] text-foreground">
														Tu agente
													</span>
												)}
												{selected && (
													<span
														className="rounded-[3px] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#111110]"
														style={{ backgroundColor: accent }}
													>
														Elegido
													</span>
												)}
											</div>
										</div>
										<div className="text-[14.5px] font-medium leading-snug text-foreground">
											{item.title}
										</div>
										<p className="text-[12.5px] leading-snug text-foreground-2">
											{item.tagline}
										</p>
									</button>
								);
							})}
						</div>

						{pick === "custom" && (
							<input
								id={topicId}
								type="text"
								maxLength={LIMA_TOPIC_MAX}
								aria-label="Tema propuesto"
								placeholder="¿Qué tema propones? (ej. Evals prácticos para agentes)"
								value={topic}
								onChange={(e) => setTopic(e.target.value)}
								className="w-full rounded-[4px] border border-[var(--ed-line-2)] bg-background px-3 py-2 text-[13.5px] text-foreground placeholder:text-foreground-3 focus:border-foreground focus:outline-none"
							/>
						)}

						{src === "agent" && (
							<div className="flex flex-wrap items-center gap-3">
								<button
									type="button"
									aria-pressed={pick === "none"}
									onClick={() => {
										setPick("none");
										setError(null);
									}}
									className="ed-label ed-link cursor-pointer"
								>
									{pick === "none"
										? "Elegido: ninguno encaja hoy"
										: "Ninguno encaja hoy"}
								</button>
							</div>
						)}

						{/* Compact Agent Strip */}
						<div className="ed-art flex flex-col gap-2.5 px-3.5 py-3">
							<div className="flex flex-wrap items-center justify-between gap-2.5">
								<div className="min-w-0">
									<p className="text-[13.5px] font-medium text-foreground">
										¿No sabes cuál? Pregúntale a tu agente.
									</p>
									<p className="text-[12px] text-foreground-3">
										Claude Code, Codex o ChatGPT · read-only, sin enviar nada.
									</p>
								</div>
								<div className="flex flex-wrap items-center gap-2">
									<button
										type="button"
										onClick={handleCopyPrompt}
										className="ed-btn ed-btn-ink"
										style={{
											minHeight: "2rem",
											padding: "0.35rem 0.75rem",
											fontSize: "13px",
										}}
									>
										{copiedPrompt ? "Copiado" : "Copy prompt"}
									</button>
									<button
										type="button"
										aria-expanded={showPrompt}
										onClick={() => setShowPrompt((v) => !v)}
										className="ed-label ed-link cursor-pointer px-1"
									>
										{showPrompt ? "Ocultar" : "Ver"}
									</button>
									<a href={LIMA_BRIEF_URL} className="ed-label ed-link px-1">
										/lima.md
									</a>
								</div>
							</div>
							{showPrompt && (
								<pre className="max-h-56 overflow-auto rounded-[4px] border border-[var(--ed-line)] bg-background p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-foreground-2">
									{AGENT_PROMPT}
								</pre>
							)}
						</div>
					</section>

					{/* Step 2: Logistics (compact horizontal pills) */}
					<section className="flex flex-col gap-3.5 border-t border-[var(--ed-line)] pt-6">
						<div className="flex items-baseline justify-between gap-2">
							<div className="flex items-baseline gap-2.5">
								<span className="ed-num">02</span>
								<h2 className="font-serif text-[22px] font-normal leading-tight text-foreground">
									Formato y precio
								</h2>
							</div>
							<span className="ed-label">Solo lo decides tú</span>
						</div>

						<div className="flex flex-col gap-3">
							<div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
								<span className="ed-label sm:w-20 sm:shrink-0">Duración</span>
								<div className="flex flex-wrap gap-2">
									{LIMA_DURATIONS.map((d) => {
										const active = duration === d.id;
										return (
											<button
												key={d.id}
												type="button"
												aria-pressed={active}
												onClick={() => setDuration(d.id)}
												style={active ? activeChipStyle : undefined}
												className="cursor-pointer rounded-[4px] border border-[var(--ed-line)] bg-background px-3 py-1.5 text-[13px] text-foreground-2 transition-colors hover:border-[var(--ed-line-2)]"
											>
												{d.label}
											</button>
										);
									})}
								</div>
							</div>

							<div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
								<span className="ed-label sm:w-20 sm:shrink-0">Precio</span>
								<div className="flex flex-wrap gap-2">
									{LIMA_PRICE_RANGES.map((p) => {
										const active = priceRange === p.id;
										return (
											<button
												key={p.id}
												type="button"
												aria-pressed={active}
												onClick={() => setPriceRange(p.id)}
												style={active ? activeChipStyle : undefined}
												className="cursor-pointer rounded-[4px] border border-[var(--ed-line)] bg-background px-3 py-1.5 text-[13px] text-foreground-2 transition-colors hover:border-[var(--ed-line-2)]"
											>
												{PRICE_PILL[p.id]}
											</button>
										);
									})}
								</div>
							</div>

							<div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
								<span className="ed-label sm:w-20 sm:shrink-0">Horario</span>
								<div className="flex flex-wrap gap-2">
									{LIMA_SCHEDULES.map((s) => {
										const active = schedule === s.id;
										return (
											<button
												key={s.id}
												type="button"
												aria-pressed={active}
												onClick={() => setSchedule(s.id)}
												style={active ? activeChipStyle : undefined}
												className="cursor-pointer rounded-[4px] border border-[var(--ed-line)] bg-background px-3 py-1.5 text-[13px] text-foreground-2 transition-colors hover:border-[var(--ed-line-2)]"
											>
												{SCHEDULE_PILL[s.id]}
											</button>
										);
									})}
								</div>
							</div>
						</div>
					</section>

					{/* Step 3: Contact + Waitlist */}
					<section className="flex flex-col gap-3.5 border-t border-[var(--ed-line)] pt-6">
						<div className="flex items-baseline justify-between gap-2">
							<div className="flex items-baseline gap-2.5">
								<span className="ed-num">03</span>
								<h2 className="font-serif text-[22px] font-normal leading-tight text-foreground">
									Lista prioritaria
								</h2>
							</div>
							{!showWhy && (
								<button
									type="button"
									onClick={() => setShowWhy(true)}
									className="ed-label ed-link cursor-pointer"
								>
									+ Agregar nota
								</button>
							)}
						</div>

						{showWhy && (
							<div className="flex flex-col gap-1">
								<div className="flex items-baseline justify-between gap-2">
									<label htmlFor={whyId} className="ed-label">
										{src === "agent"
											? "Razón de tu agente (editable)"
											: "¿Qué quieres resolver ese día? (opcional)"}
									</label>
									<span className="ed-num">
										{why.length}/{LIMA_WHY_MAX}
									</span>
								</div>
								<input
									id={whyId}
									type="text"
									maxLength={LIMA_WHY_MAX}
									placeholder="Ej. Tengo una landing con Claude Code y quiero subirle el nivel"
									value={why}
									onChange={(e) => setWhy(e.target.value)}
									className="w-full rounded-[4px] border border-[var(--ed-line)] bg-background px-3 py-2 text-[13.5px] text-foreground placeholder:text-foreground-3 focus:border-foreground focus:outline-none"
								/>
							</div>
						)}

						<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
							<input
								id={emailId}
								type="email"
								required
								aria-label="Tu correo"
								autoComplete="email"
								placeholder="tu@correo.com (obligatorio)"
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								className="w-full rounded-[4px] border border-[var(--ed-line-2)] bg-background px-3 py-2 text-[13.5px] text-foreground placeholder:text-foreground-3 focus:border-foreground focus:outline-none"
							/>
							<input
								id={whatsappId}
								type="tel"
								aria-label="WhatsApp opcional"
								autoComplete="tel"
								placeholder="WhatsApp opcional (+51 999 888 777)"
								value={whatsapp}
								onChange={(e) => setWhatsapp(e.target.value)}
								className="w-full rounded-[4px] border border-[var(--ed-line)] bg-background px-3 py-2 text-[13.5px] text-foreground placeholder:text-foreground-3 focus:border-foreground focus:outline-none"
							/>
						</div>

						<label className="flex cursor-pointer items-start gap-2 text-[12.5px] leading-relaxed text-foreground-2">
							<input
								type="checkbox"
								checked={tasteOptIn}
								onChange={(e) => setTasteOptIn(e.target.checked)}
								className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-foreground"
							/>
							<span>
								Avísame también de la próxima edición online de{" "}
								<a
									href="https://tastehacking.dev"
									target="_blank"
									rel="noopener noreferrer"
									className="ed-link text-foreground"
								>
									tastehacking.dev
								</a>
								.
							</span>
						</label>

						{error && (
							<p
								role="alert"
								className="rounded-[4px] border border-foreground/40 bg-[var(--ed-wash)] px-3 py-2 text-[13px] text-foreground"
							>
								{error}
							</p>
						)}

						<div className="flex flex-wrap items-center gap-3 pt-0.5">
							<button
								type="submit"
								disabled={submitting}
								style={{
									backgroundColor: "#FF3D00",
									borderColor: "#FF3D00",
									color: "#fbfaf7",
									boxShadow: "3px 3px 0 rgba(255, 61, 0, 0.28)",
								}}
								className="ed-btn disabled:opacity-60"
							>
								{submitting
									? "Guardando..."
									: "Enviar voto y entrar a la lista"}
							</button>
							<span className="ed-label">1 voto por correo · sin spam</span>
						</div>
					</section>
				</form>
			)}

			<LimaScoreboard tally={tally} />
		</div>
	);
}
