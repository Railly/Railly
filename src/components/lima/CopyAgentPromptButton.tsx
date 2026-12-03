import { useState } from "react";
import { buildAgentPrompt } from "@/lib/lima-workshop";

const PROMPT = buildAgentPrompt();

export default function CopyAgentPromptButton() {
	const [copied, setCopied] = useState(false);

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(PROMPT);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2400);
		} catch {
			// fallback
			const el = document.createElement("textarea");
			el.value = PROMPT;
			el.setAttribute("readonly", "");
			el.style.position = "fixed";
			el.style.opacity = "0";
			document.body.appendChild(el);
			el.select();
			document.execCommand("copy");
			document.body.removeChild(el);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2400);
		}
	};

	return (
		<button type="button" onClick={handleCopy} className="ed-btn ed-btn-ink">
			{copied ? "Prompt copiado" : "Copy prompt para tu agente"}
		</button>
	);
}
