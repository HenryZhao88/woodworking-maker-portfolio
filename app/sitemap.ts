import type { MetadataRoute } from "next";
import { projects } from "@/content/projects";
import { normalHome, siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", normalHome, "/fun", ...projects.map((p) => `/${p.slug}`)].map((path) => ({ url: `${siteUrl}${path}` }));
}
