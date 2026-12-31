import type { MetadataRoute } from "next";
import { getContent } from "@/lib/content-store";
import { SITE_URL } from "@/lib/site-url";
import { href, LOCALES } from "@/lib/i18n";

// Pages and services can be added from the dashboard, so rebuild the sitemap at most hourly.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { services, customPages = [] } = await getContent();
  const paths = [
    "/", "/services", ...services.map((s) => `/services/${s.slug}`), "/work", "/about", "/support", "/contact", "/privacy",
    ...customPages.filter((p) => p.published).map((p) => `/${p.slug}`),
  ];
  return LOCALES.flatMap((lang) =>
    paths.map((p) => ({
      url: `${SITE_URL}${href(lang, p)}`,
      lastModified: new Date(),
      changeFrequency: "monthly" as const,
      priority: p === "/" ? 1 : p.startsWith("/services") ? 0.9 : 0.6,
      alternates: { languages: { en: `${SITE_URL}${href("en", p)}`, ar: `${SITE_URL}${href("ar", p)}` } },
    })),
  );
}
