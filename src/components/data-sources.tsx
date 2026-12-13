/** The required data attribution (PRODUCT.md): Settings, the landing page and the desktop sidebar show it. */
export const SOURCES = [
  { name: "AniList", href: "https://anilist.co" },
  { name: "MyAnimeList", href: "https://myanimelist.net" },
  { name: "AniDB", href: "https://anidb.net" },
  {
    name: "anime-offline-database (manami-project, ODbL)",
    href: "https://github.com/manami-project/anime-offline-database",
  },
];

/** "Data: AniList · MyAnimeList · …", each name linked to its source (DESIGN.md "Data sources"). */
export function DataSources({ className = "" }: { className?: string }) {
  return (
    <p
      className={`text-ink-subtle flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed ${className}`}
    >
      <span>Data:</span>
      {SOURCES.map((source, i) => (
        <span key={source.name} className="whitespace-nowrap">
          <a
            href={source.href}
            className="hover:text-ink underline underline-offset-4"
          >
            {source.name}
          </a>
          {i < SOURCES.length - 1 && <span aria-hidden="true"> ·</span>}
        </span>
      ))}
    </p>
  );
}
