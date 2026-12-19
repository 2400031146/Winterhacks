/** Head metadata for signed-in workspaces: titled, described, and kept out of search indexes. */
export function pageHead(title: string, description: string) {
  const full = `${title} — HavenMesh`;
  return {
    meta: [
      { title: full },
      { name: "description", content: description },
      { property: "og:title", content: full },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  };
}
