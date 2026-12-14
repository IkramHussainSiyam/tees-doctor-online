import type { AstroIntegration } from "astro";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

interface NoindexSitemapFilter {
  integration: AstroIntegration;
  filter: (url: string) => boolean;
}

function getAttribute(tag: string, name: string): string | undefined {
  const match = tag.match(
    new RegExp(
      `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
      "i",
    ),
  );

  return match?.[1] ?? match?.[2] ?? match?.[3];
}

function decodeHtmlEntities(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

function collectNoindexUrls(outputDirectory: string): Set<string> {
  const excludedUrls = new Set<string>();

  function visitDirectory(directory: string): void {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);

      if (entry.isDirectory()) {
        visitDirectory(path);
        continue;
      }

      if (!entry.isFile() || !entry.name.endsWith(".html")) continue;

      const html = readFileSync(path, "utf8");
      const metaTags = [...html.matchAll(/<meta\b[^>]*>/gi)].map(
        ([tag]) => tag,
      );
      const robotsTag = metaTags.find(
        (tag) => getAttribute(tag, "name")?.toLowerCase() === "robots",
      );
      const robotsDirectives = getAttribute(robotsTag ?? "", "content");
      const isNoindex = robotsDirectives
        ?.split(",")
        .some((directive) => directive.trim().toLowerCase() === "noindex");

      if (!isNoindex) continue;

      const sitemapUrl = getAttribute(robotsTag ?? "", "data-sitemap-url");
      const canonicalTag = [...html.matchAll(/<link\b[^>]*>/gi)]
        .map(([tag]) => tag)
        .find((tag) => getAttribute(tag, "rel")?.toLowerCase() === "canonical");
      const canonicalUrl =
        sitemapUrl ?? getAttribute(canonicalTag ?? "", "href");

      if (!canonicalUrl) {
        throw new Error(
          `Cannot exclude noindex page from sitemap because it has no sitemap or canonical URL: ${path}`,
        );
      }

      excludedUrls.add(decodeHtmlEntities(canonicalUrl));
    }
  }

  visitDirectory(outputDirectory);
  return excludedUrls;
}

export function createNoindexSitemapFilter(): NoindexSitemapFilter {
  let outputDirectory = fileURLToPath(new URL("./dist/", import.meta.url));
  let noindexUrls: Set<string> | undefined;

  const integration: AstroIntegration = {
    name: "Tees Doctor Online:noindex-sitemap-filter",
    hooks: {
      "astro:config:done": ({ config }) => {
        outputDirectory = fileURLToPath(config.outDir);
        noindexUrls = undefined;
      },
    },
  };

  return {
    integration,
    filter: (url) => {
      noindexUrls ??= collectNoindexUrls(outputDirectory);
      return !noindexUrls.has(url);
    },
  };
}
