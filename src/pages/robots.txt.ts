import type { APIRoute } from "astro";

export const GET: APIRoute = ({ site }) => {
  if (!site) {
    throw new Error("Set the site URL in astro.config.mjs to generate robots.txt.");
  }

  const sitemapURL = new URL("/sitemap-index.xml", site);

  return new Response(`User-agent: *\nAllow: /\nSitemap: ${sitemapURL.href}\n`, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
};
