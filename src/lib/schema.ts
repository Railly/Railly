import { siteConfig } from "@/config/site";
import { serviceForPath } from "./services";

export interface SchemaProps {
	title: string;
	description: string;
	canonicalURL: URL;
	socialImageURL: URL;
	article: boolean;
	publishedTime?: Date;
	modifiedTime?: Date;
	readingTimeMinutes?: number;
	wordCount?: number;
}

export function buildSchemaGraph(props: SchemaProps): object {
	const graph: Record<string, unknown>[] = [
		{
			"@type": "WebSite",
			"@id": `${siteConfig.url}/#website`,
			url: siteConfig.url,
			name: siteConfig.name,
			description: siteConfig.description,
			inLanguage: "en-US",
		},
		{
			"@type": "Organization",
			"@id": "https://crafter.run/#organization",
			name: "Crafter Station",
			url: "https://crafter.run",
		},
		{
			"@type": "Person",
			"@id": `${siteConfig.url}/#person`,
			name: siteConfig.author,
			url: siteConfig.url,
			image: `${siteConfig.url}/images/profile.webp`,
			sameAs: [
				siteConfig.links.twitter,
				siteConfig.links.github,
				siteConfig.links.linkedin,
				"https://www.youtube.com/@raillydev",
				"https://railly.substack.com",
			],
			jobTitle: "Software Engineer",
			nationality: { "@type": "Country", name: "Peru" },
			homeLocation: { "@type": "Place", name: "Buenos Aires, Argentina" },
			knowsAbout: [
				"AI agents",
				"Developer tools",
				"Agent-first CLIs",
				"Open source software",
				"Design engineering",
				"Interactive and 3D interfaces",
				"Product distribution",
				"TypeScript",
				"Next.js",
			],
			description: siteConfig.description,
			worksFor: {
				"@type": "Organization",
				name: "Vercel",
				url: "https://vercel.com",
			},
			founder: { "@id": "https://crafter.run/#organization" },
			alumniOf: {
				"@type": "CollegeOrUniversity",
				name: "Universidad Nacional Mayor de San Marcos",
				url: "https://unmsm.edu.pe",
			},
		},
	];
	const service = serviceForPath(props.canonicalURL.pathname);
	if (service) {
		const url = `${siteConfig.url}${service.path}`;
		graph.push(
			{
				"@type": "WebPage",
				"@id": `${url}#page`,
				url,
				name: service.title,
				description: service.description,
				isPartOf: { "@id": `${siteConfig.url}/#website` },
				mainEntity: { "@id": `${url}#service` },
				inLanguage: "en",
			},
			{
				"@type": "Service",
				"@id": `${url}#service`,
				name: service.heading,
				url,
				description: service.description,
				provider: { "@id": `${siteConfig.url}/#person` },
				availableChannel: {
					"@type": "ServiceChannel",
					serviceUrl: url,
					availableLanguage: ["English", "Spanish"],
				},
			},
		);
	}
	if (props.article && props.publishedTime) {
		const blogPosting: Record<string, unknown> = {
			"@type": "BlogPosting",
			headline: props.title,
			description: props.description,
			image: props.socialImageURL.toString(),
			datePublished: props.publishedTime.toISOString(),
			dateModified: (props.modifiedTime || props.publishedTime).toISOString(),
			author: { "@id": `${siteConfig.url}/#person` },
			publisher: { "@id": `${siteConfig.url}/#person` },
			mainEntityOfPage: { "@id": props.canonicalURL.toString() },
		};
		if (props.readingTimeMinutes) {
			blogPosting.timeRequired = `PT${props.readingTimeMinutes}M`;
		}
		if (props.wordCount) {
			blogPosting.wordCount = props.wordCount;
		}
		graph.push(blogPosting);
	}
	const breadcrumbItems: Record<string, unknown>[] = [
		{ "@type": "ListItem", position: 1, name: "Home", item: siteConfig.url },
	];
	if (props.article) {
		breadcrumbItems.push({
			"@type": "ListItem",
			position: 2,
			name: "Writing",
			item: `${siteConfig.url}/writing`,
		});
		breadcrumbItems.push({
			"@type": "ListItem",
			position: 3,
			name: props.title,
		});
	} else if (props.canonicalURL.pathname !== "/") {
		breadcrumbItems.push({
			"@type": "ListItem",
			position: 2,
			name: props.title,
		});
	}
	if (breadcrumbItems.length > 1) {
		graph.push({ "@type": "BreadcrumbList", itemListElement: breadcrumbItems });
	}
	return { "@context": "https://schema.org", "@graph": graph };
}
