import type { LimaTallySummary } from "@/lib/lima-store";
import {
	LIMA_AGENT_THRESHOLD,
	LIMA_PUBLIC_THRESHOLD,
	LIMA_TOPICS,
	type LimaPickSlug,
} from "@/lib/lima-workshop";

interface Props {
	tally: LimaTallySummary;
}

export default function LimaScoreboard({ tally }: Props) {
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
		<section className="flex flex-col gap-3.5 border-t border-[var(--ed-line)] pt-7">
			<div className="flex flex-wrap items-baseline justify-between gap-2">
				<div className="flex items-baseline gap-2.5">
					<span className="ed-num">04</span>
					<h2 className="font-serif text-[22px] font-normal leading-tight text-foreground">
						Marcador: humanos vs agentes
					</h2>
				</div>
				<span className="ed-num">
					{tally.publicUnlocked
						? `${tally.total} ${tally.total === 1 ? "voto" : "votos"}`
						: `${tally.total}/${LIMA_PUBLIC_THRESHOLD} para abrir`}
				</span>
			</div>

			{tally.publicUnlocked ? (
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div className="ed-tile flex flex-col gap-2.5 p-4">
						<div className="flex items-baseline justify-between">
							<span className="text-[13.5px] font-medium text-foreground">
								Voto humano
							</span>
							<span className="ed-num">{tally.total}</span>
						</div>
						<div className="flex flex-col gap-2">
							{tallyRows.map((row) => {
								const count = tally.human[row.slug];
								const pct =
									tally.total > 0 ? Math.round((count / tally.total) * 100) : 0;
								return (
									<div key={row.slug} className="flex flex-col gap-1">
										<div className="flex items-baseline justify-between gap-2 text-[12.5px]">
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

					<div className="ed-tile flex flex-col gap-2.5 p-4">
						<div className="flex items-baseline justify-between">
							<span className="text-[13.5px] font-medium text-foreground">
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
								<div className="flex flex-col gap-2">
									{tallyRows.map((row) => {
										const count = tally.agent[row.slug];
										const pct =
											tally.agentTotal > 0
												? Math.round((count / tally.agentTotal) * 100)
												: 0;
										return (
											<div key={row.slug} className="flex flex-col gap-1">
												<div className="flex items-baseline justify-between gap-2 text-[12.5px]">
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
								<p className="mt-auto border-t border-[var(--ed-line)] pt-2 text-[12px] text-foreground-3">
									<span className="font-mono text-foreground">
										{tally.overrideRate}%
									</span>{" "}
									cambió lo que le recomendó su agente.
								</p>
							</>
						) : (
							<p className="text-[12.5px] leading-relaxed text-foreground-2">
								Faltan{" "}
								<span className="font-mono text-foreground">
									{tally.remainingForAgentBoard}
								</span>{" "}
								votos en modo agente para abrir esta columna.
							</p>
						)}
					</div>
				</div>
			) : (
				<div className="ed-art flex flex-col gap-2.5 px-4 py-3.5">
					<div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] text-foreground-2">
						<span>
							{tally.total === 0
								? `Votación recién abierta. Se destapa al llegar a ${LIMA_PUBLIC_THRESHOLD} votos para evitar sesgo inicial.`
								: `Faltan ${tally.remainingForPublicBoard} ${tally.remainingForPublicBoard === 1 ? "voto" : "votos"} para destapar el marcador en vivo.`}
						</span>
						<span className="ed-num">
							Agentes: {tally.agentTotal}/{LIMA_AGENT_THRESHOLD}
						</span>
					</div>
					<div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-[var(--ed-line)]">
						<div
							className="h-full transition-[width] duration-300"
							style={{
								backgroundColor: "#FF3D00",
								width: `${Math.min(100, Math.round((tally.total / LIMA_PUBLIC_THRESHOLD) * 100))}%`,
							}}
						/>
					</div>
				</div>
			)}

			<p className="ed-label flex flex-wrap items-center gap-x-2 gap-y-1">
				<span>Datos en vivo desde</span>
				<a href="/api/lima" className="ed-link text-foreground-2">
					/api/lima
				</a>
				<span>·</span>
				<a
					href="https://github.com/Railly/Railly/blob/main/src/lib/lima-store.ts"
					target="_blank"
					rel="noopener noreferrer"
					className="ed-link text-foreground-2"
				>
					código abierto en GitHub
				</a>
				<span>· cero números inflados.</span>
			</p>
		</section>
	);
}
