// @ts-check

import mdx from "@astrojs/mdx";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import vesperDark from "./public/themes/vesper-dark.json";
import vesperLight from "./public/themes/vesper-light.json";

// https://astro.build/config
export default defineConfig({
	site: "https://www.railly.dev",
	output: "server",

	vite: {
		plugins: [tailwindcss()],
		ssr: {
			noExternal: ["react-tweet"],
		},
	},

	integrations: [
		sitemap({
			filter: (url) =>
				!["/mentoring/report", "/meet"].includes(
					new URL(url).pathname.replace(/\/$/, ""),
				),
			serialize: (item) => {
				const url = new URL(item.url);
				if (url.pathname !== "/")
					url.pathname = url.pathname.replace(/\/$/, "");
				return { ...item, url: url.href };
			},
		}),
		mdx({
			remarkPlugins: [remarkMath],
			rehypePlugins: [rehypeKatex],
		}),
		react(),
	],

	markdown: {
		shikiConfig: {
			themes: {
				// @ts-expect-error
				light: vesperLight,
				// @ts-expect-error
				dark: vesperDark,
			},
			defaultColor: "light",
			cssVariablePrefix: "--shiki-",
			transformers: [
				{
					line(node, line) {
						node.properties["data-line"] = line;
						this.addClassToHast(node, "line");
					},
				},
			],
		},
	},
	adapter: vercel({
		webAnalytics: {
			enabled: true,
		},
	}),
});
