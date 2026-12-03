import { useEffect, useId, useState } from "react";
import type { LimaTallySummary } from "@/lib/lima-store";
import {
	buildAgentPrompt,
	getPickMeta,
	LIMA_AGENT_THRESHOLD,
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

interface Props {
	formToken: string;
	initialTally: LimaTallySummary;
}

const AGENT_PROMPT = buildAgentPrompt();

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
			if (parsed.why) setWhy(parsed.why);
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

	const tallyRows = [
		...LIMA_TOPICS.map((t) => ({
			slug: t.slug as LimaPickSlug,
			label: t.shortTitle,
		})),
		...(tally.human.custom > 0 || tally.agent.custom > 0
			? [{ slug: "custom" as LimaPickSlug, label: "Otro tema" }]
			: []),
	];

	return (
		<div className="ed mt-12 flex flex-col gap-14">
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
							. Si el tema que elegiste sale ganador, te aviso antes de abrir el
							registro público.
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
					className="flex flex-col gap-10"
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
					<section className="flex flex-col gap-4">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<div className="flex items-baseline gap-3">
								<span className="ed-num">01</span>
								<h2 className="font-serif text-[24px] font-normal leading-tight text-foreground">
									¿Qué tema te serviría de verdad?
								</h2>
							</div>
							<span className="ed-label">Elige 1 para votar</span>
						</div>

						{src === "agent" && agentMeta && (
							<output className="ed-tile ed-rise flex flex-col gap-2 bg-[var(--ed-wash)] px-4 py-3.5">
								<div className="flex flex-wrap items-baseline justify-between gap-2">
									<span className="text-[14px] font-medium text-foreground">
										Tu agente recomienda: {agentMeta.title}
									</span>
									<span className="ed-label">
										Todavía no se ha enviado nada
									</span>
								</div>
								<p className="text-[13px] leading-relaxed text-foreground-2">
									Puedes confirmar esa tarjeta, elegir otra distinta o editar la
									razón abajo antes de enviar.
								</p>
							</output>
						)}

						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
							{LIMA_TOPICS.map((item) => {
								const selected = pick === item.slug;
								const isAgentPick = src === "agent" && pickAgent === item.slug;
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
														borderColor: "var(--color-foreground)",
														background: "var(--ed-wash)",
														boxShadow: "4px 4px 0 var(--ed-shadow-2)",
													}
												: undefined
										}
										className={`ed-tile flex cursor-pointer flex-col gap-2.5 p-4 text-left transition-[border-color,background-color,translate,box-shadow] duration-150 ${
											selected
												? "-translate-x-px -translate-y-px"
												: "bg-background hover:border-[var(--ed-line-2)]"
										}`}
									>
										<div className="flex items-center justify-between gap-2">
											<span className="ed-num">{item.number}</span>
											<div className="flex items-center gap-2">
												{isAgentPick && (
													<span className="rounded-[3px] border border-[var(--ed-line-2)] bg-background px-1.5 py-0.5 font-mono text-[10.5px] text-foreground">
														Tu agente
													</span>
												)}
												{selected && (
													<span className="rounded-[3px] bg-foreground px-1.5 py-0.5 font-mono text-[10.5px] text-background">
														Elegido
													</span>
												)}
											</div>
										</div>
										<div className="text-[15px] font-medium leading-snug text-foreground">
											{item.title}
										</div>
										<p className="text-[13.5px] leading-relaxed text-foreground-2">
											{item.tagline}
										</p>
										<p className="mt-auto border-t border-[var(--ed-line)] pt-2 text-[12px] leading-relaxed text-foreground-3">
											Sales con: {item.deliverable}
										</p>
									</button>
								);
							})}
						</div>

						<div className="flex flex-wrap items-center gap-3 pt-1">
							<button
								type="button"
								aria-pressed={pick === "custom"}
								onClick={() => {
									setPick("custom");
									setError(null);
								}}
								className={`ed-label cursor-pointer rounded-[4px] border px-3 py-1.5 transition-colors ${
									pick === "custom"
										? "border-foreground bg-[var(--ed-wash)] text-foreground"
										: "border-[var(--ed-line)] hover:border-[var(--ed-line-2)]"
								}`}
							>
								+ Proponer otro tema
							</button>
							{(src === "agent" || pick === "none") && (
								<button
									type="button"
									aria-pressed={pick === "none"}
									onClick={() => {
										setPick("none");
										setError(null);
									}}
									className={`ed-label cursor-pointer rounded-[4px] border px-3 py-1.5 transition-colors ${
										pick === "none"
											? "border-foreground bg-[var(--ed-wash)] text-foreground"
											: "border-[var(--ed-line)] hover:border-[var(--ed-line-2)]"
									}`}
								>
									Ninguno encaja hoy
								</button>
							)}
						</div>

						{pick === "custom" && (
							<div className="flex flex-col gap-1.5">
								<label htmlFor={topicId} className="ed-label">
									¿Qué tema te gustaría ver en Lima? (máx. {LIMA_TOPIC_MAX}{" "}
									caracteres)
								</label>
								<input
									id={topicId}
									type="text"
									maxLength={LIMA_TOPIC_MAX}
									placeholder="Ej. Evals prácticos para agentes en producción"
									value={topic}
									onChange={(e) => setTopic(e.target.value)}
									className="w-full rounded-[4px] border border-[var(--ed-line-2)] bg-background px-3 py-2 text-[14px] text-foreground placeholder:text-foreground-3 focus:border-foreground focus:outline-none"
								/>
							</div>
						)}

						{(src === "agent" || pick) && (
							<div className="flex flex-col gap-1.5">
								<div className="flex items-baseline justify-between gap-2">
									<label htmlFor={whyId} className="ed-label">
										{src === "agent"
											? "Razón sugerida por tu agente (puedes editarla)"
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
									placeholder="Ej. Tengo una landing armada con Claude Code y quiero que no parezca template"
									value={why}
									onChange={(e) => setWhy(e.target.value)}
									className="w-full rounded-[4px] border border-[var(--ed-line)] bg-background px-3 py-2 text-[14px] text-foreground placeholder:text-foreground-3 focus:border-foreground focus:outline-none"
								/>
							</div>
						)}

						{/* Secondary Agent Path */}
						<div className="ed-art mt-2 flex flex-col gap-3 p-4 sm:p-5">
							<div className="flex flex-wrap items-baseline justify-between gap-2">
								<span className="ed-label">Modo agente · opcional</span>
								<a href={LIMA_BRIEF_URL} className="ed-label ed-link">
									/lima.md
								</a>
							</div>
							<div className="space-y-1">
								<p className="text-[15px] font-medium text-foreground">
									¿No sabes cuál elegir? Pregúntale a tu agente.
								</p>
								<p className="text-[13.5px] leading-relaxed text-foreground-2">
									Pega este prompt en Claude Code, Codex, Cursor o ChatGPT. Tu
									agente no envía nada: revisa tu contexto, te explica qué tema
									te conviene y te devuelve un link para que tú decidas.
								</p>
							</div>
							<div className="flex flex-wrap items-center gap-2.5 pt-1">
								<button
									type="button"
									onClick={handleCopyPrompt}
									className="ed-btn ed-btn-ink"
								>
									{copiedPrompt
										? "Prompt copiado"
										: "Copy prompt para tu agente"}
								</button>
								<button
									type="button"
									aria-expanded={showPrompt}
									onClick={() => setShowPrompt((v) => !v)}
									className="ed-btn"
								>
									{showPrompt ? "Ocultar prompt" : "Ver prompt"}
								</button>
							</div>
							{showPrompt && (
								<pre className="mt-1 max-h-64 overflow-auto rounded-[4px] border border-[var(--ed-line)] bg-background p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-foreground-2">
									{AGENT_PROMPT}
								</pre>
							)}
						</div>
					</section>

					{/* Step 2: Logistics */}
					<section className="flex flex-col gap-6 border-t border-[var(--ed-line)] pt-8">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<div className="flex items-baseline gap-3">
								<span className="ed-num">02</span>
								<h2 className="font-serif text-[24px] font-normal leading-tight text-foreground">
									Duración, precio y horario
								</h2>
							</div>
							<span className="ed-label">Solo lo decides tú</span>
						</div>

						<div className="flex flex-col gap-2">
							<span className="ed-label">¿Cuántas horas te parece ideal?</span>
							<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
								{LIMA_DURATIONS.map((d) => {
									const active = duration === d.id;
									return (
										<button
											key={d.id}
											type="button"
											aria-pressed={active}
											onClick={() => setDuration(d.id)}
											style={
												active
													? {
															borderColor: "var(--color-foreground)",
															background: "var(--ed-wash)",
															boxShadow: "3px 3px 0 var(--ed-shadow-2)",
														}
													: undefined
											}
											className="ed-tile flex cursor-pointer flex-col gap-0.5 bg-background px-3.5 py-2.5 text-left transition-colors"
										>
											<span className="text-[14px] font-medium text-foreground">
												{d.label}
											</span>
											<span className="text-[12px] text-foreground-3">
												{d.detail}
											</span>
										</button>
									);
								})}
							</div>
						</div>

						<div className="flex flex-col gap-2">
							<span className="ed-label">
								¿Cuánto estarías dispuesto a pagar en Lima? (incluye sala, café
								y material)
							</span>
							<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
								{LIMA_PRICE_RANGES.map((p) => {
									const active = priceRange === p.id;
									return (
										<button
											key={p.id}
											type="button"
											aria-pressed={active}
											onClick={() => setPriceRange(p.id)}
											style={
												active
													? {
															borderColor: "var(--color-foreground)",
															background: "var(--ed-wash)",
															boxShadow: "3px 3px 0 var(--ed-shadow-2)",
														}
													: undefined
											}
											className="ed-tile flex cursor-pointer items-baseline justify-between gap-2 bg-background px-3.5 py-2.5 text-left transition-colors"
										>
											<span className="text-[14px] font-medium text-foreground">
												{p.label}
											</span>
											<span className="ed-label">{p.detail}</span>
										</button>
									);
								})}
							</div>
						</div>

						<div className="flex flex-col gap-2">
							<span className="ed-label">¿Qué horario te funciona mejor?</span>
							<div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
								{LIMA_SCHEDULES.map((s) => {
									const active = schedule === s.id;
									return (
										<button
											key={s.id}
											type="button"
											aria-pressed={active}
											onClick={() => setSchedule(s.id)}
											style={
												active
													? {
															borderColor: "var(--color-foreground)",
															background: "var(--ed-wash)",
															boxShadow: "3px 3px 0 var(--ed-shadow-2)",
														}
													: undefined
											}
											className="ed-tile flex cursor-pointer flex-col gap-0.5 bg-background px-3.5 py-2.5 text-left transition-colors"
										>
											<span className="text-[14px] font-medium text-foreground">
												{s.label}
											</span>
											<span className="text-[12px] text-foreground-3">
												{s.detail}
											</span>
										</button>
									);
								})}
							</div>
						</div>
					</section>

					{/* Step 3: Contact + Waitlist */}
					<section className="flex flex-col gap-4 border-t border-[var(--ed-line)] pt-8">
						<div className="flex flex-wrap items-baseline justify-between gap-2">
							<div className="flex items-baseline gap-3">
								<span className="ed-num">03</span>
								<h2 className="font-serif text-[24px] font-normal leading-tight text-foreground">
									Lista prioritaria
								</h2>
							</div>
							<span className="ed-label">1 voto por correo</span>
						</div>

						<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
							<div className="flex flex-col gap-1.5">
								<label htmlFor={emailId} className="ed-label">
									Tu correo (obligatorio)
								</label>
								<input
									id={emailId}
									type="email"
									required
									autoComplete="email"
									placeholder="tu@correo.com"
									value={email}
									onChange={(e) => setEmail(e.target.value)}
									className="w-full rounded-[4px] border border-[var(--ed-line-2)] bg-background px-3 py-2 text-[14px] text-foreground placeholder:text-foreground-3 focus:border-foreground focus:outline-none"
								/>
							</div>

							<div className="flex flex-col gap-1.5">
								<label htmlFor={whatsappId} className="ed-label">
									WhatsApp (opcional, para avisarte primero)
								</label>
								<input
									id={whatsappId}
									type="tel"
									autoComplete="tel"
									placeholder="+51 999 888 777"
									value={whatsapp}
									onChange={(e) => setWhatsapp(e.target.value)}
									className="w-full rounded-[4px] border border-[var(--ed-line)] bg-background px-3 py-2 text-[14px] text-foreground placeholder:text-foreground-3 focus:border-foreground focus:outline-none"
								/>
							</div>
						</div>

						<label className="flex cursor-pointer items-start gap-2.5 pt-1 text-[13.5px] leading-relaxed text-foreground-2">
							<input
								type="checkbox"
								checked={tasteOptIn}
								onChange={(e) => setTasteOptIn(e.target.checked)}
								className="mt-1 h-4 w-4 shrink-0 accent-foreground"
							/>
							<span>
								Avísame también cuando abra la próxima edición de{" "}
								<a
									href="https://tastehacking.dev"
									target="_blank"
									rel="noopener noreferrer"
									className="ed-link text-foreground"
								>
									tastehacking.dev
								</a>{" "}
								(si ya estás en esa waitlist, tendrás invitación prioritaria con
								descuento).
							</span>
						</label>

						{error && (
							<p
								role="alert"
								className="rounded-[4px] border border-foreground/40 bg-[var(--ed-wash)] px-3.5 py-2.5 text-[13.5px] text-foreground"
							>
								{error}
							</p>
						)}

						<div className="flex flex-wrap items-center gap-3 pt-1">
							<button
								type="submit"
								disabled={submitting}
								className="ed-btn ed-btn-ink disabled:opacity-60"
							>
								{submitting
									? "Guardando..."
									: "Enviar voto y entrar a la lista"}
							</button>
							<span className="ed-label">
								Sin spam. Solo aviso de fecha y cupos.
							</span>
						</div>
					</section>
				</form>
			)}

			{/* Scoreboard: Humanos vs Agentes */}
			<section className="flex flex-col gap-5 border-t border-[var(--ed-line)] pt-10">
				<div className="flex flex-wrap items-baseline justify-between gap-2">
					<div className="flex items-baseline gap-3">
						<span className="ed-num">04</span>
						<h2 className="font-serif text-[24px] font-normal leading-tight text-foreground">
							Marcador: humanos vs agentes
						</h2>
					</div>
					<span className="ed-num">
						{tally.total} {tally.total === 1 ? "voto" : "votos"}
					</span>
				</div>

				<div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
					<div className="ed-tile flex flex-col gap-3 p-4">
						<div className="flex items-baseline justify-between">
							<span className="text-[14px] font-medium text-foreground">
								Voto humano
							</span>
							<span className="ed-num">{tally.total}</span>
						</div>
						<div className="flex flex-col gap-2.5">
							{tallyRows.map((row) => {
								const count = tally.human[row.slug];
								const pct =
									tally.total > 0 ? Math.round((count / tally.total) * 100) : 0;
								return (
									<div key={row.slug} className="flex flex-col gap-1">
										<div className="flex items-baseline justify-between gap-2 text-[13px]">
											<span className="text-foreground-2">{row.label}</span>
											<span className="ed-num">
												{count} ({pct}%)
											</span>
										</div>
										<div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-[var(--ed-line)]">
											<div
												className="h-full bg-foreground transition-[width] duration-300"
												style={{ width: `${pct}%` }}
											/>
										</div>
									</div>
								);
							})}
						</div>
					</div>

					<div className="ed-tile flex flex-col gap-3 p-4">
						<div className="flex items-baseline justify-between">
							<span className="text-[14px] font-medium text-foreground">
								Modo agente (autodeclarado)
							</span>
							<span className="ed-num">
								{tally.agentUnlocked
									? `${tally.agentTotal}`
									: `${tally.agentTotal}/${LIMA_AGENT_THRESHOLD}`}
							</span>
						</div>

						{tally.agentUnlocked ? (
							<>
								<div className="flex flex-col gap-2.5">
									{tallyRows.map((row) => {
										const count = tally.agent[row.slug];
										const pct =
											tally.agentTotal > 0
												? Math.round((count / tally.agentTotal) * 100)
												: 0;
										return (
											<div key={row.slug} className="flex flex-col gap-1">
												<div className="flex items-baseline justify-between gap-2 text-[13px]">
													<span className="text-foreground-2">{row.label}</span>
													<span className="ed-num">
														{count} ({pct}%)
													</span>
												</div>
												<div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-[var(--ed-line)]">
													<div
														className="h-full bg-foreground/70 transition-[width] duration-300"
														style={{ width: `${pct}%` }}
													/>
												</div>
											</div>
										);
									})}
								</div>
								<p className="mt-auto border-t border-[var(--ed-line)] pt-2.5 text-[12.5px] text-foreground-3">
									<span className="font-mono text-foreground">
										{tally.overrideRate}%
									</span>{" "}
									cambió lo que le recomendó su agente antes de votar.
								</p>
							</>
						) : (
							<div className="ed-art flex flex-1 flex-col justify-between gap-3 p-3.5">
								<p className="text-[13px] leading-relaxed text-foreground-2">
									{tally.remainingForAgentBoard === 1 ? "Falta " : "Faltan "}
									<span className="font-mono text-foreground">
										{tally.remainingForAgentBoard}
									</span>{" "}
									{tally.remainingForAgentBoard === 1 ? "voto" : "votos"} usando
									el modo agente para abrir esta columna y ver qué porcentaje le
									hace caso a su agente.
								</p>
								<div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-[var(--ed-line)]">
									<div
										className="h-full bg-foreground transition-[width] duration-300"
										style={{
											width: `${Math.min(100, Math.round((tally.agentTotal / LIMA_AGENT_THRESHOLD) * 100))}%`,
										}}
									/>
								</div>
							</div>
						)}
					</div>
				</div>
			</section>
		</div>
	);
}
