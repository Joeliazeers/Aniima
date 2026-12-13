"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { changeListEntry } from "@/app/(app)/list/actions";
import { MediaCompact } from "@/components/media/media-compact";
import {
  CheckIcon,
  CloseIcon,
  PlusIcon,
  ReturnIcon,
  SearchIcon,
} from "@/components/ui/icons";
import { cx } from "@/components/ui/cx";
import type { MediaCard } from "@/server/catalog/repo";
import { browseQueryString } from "@/server/catalog/browse-query";
import { mediaPath } from "@/server/catalog/media-path";
import { useCatalogSearch } from "./use-catalog-search";
import { displayTitle } from "@/lib/display-title";
import { config } from "@/config";

const noSubscribe = () => () => undefined;
const KIND_LABEL = { anime: "Anime", manga: "Manga" } as const;

/** Global search (docs/plan/06): ⌘K / Ctrl+K, grouped results, Enter without a selection opens /browse. */
export function SearchPalette({
  debounceMs,
  triggerClassName = "border-border-control text-ink-muted hover:bg-surface-2 inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border px-3 text-sm lg:min-w-48 lg:justify-between",
}: {
  debounceMs: number;
  /** The desktop title bar's compact trigger (docs/plan/10). */
  triggerClassName?: string;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(-1);
  // The platform is only known on the client; the server and the first paint say "Ctrl K".
  const shortcut = useSyncExternalStore(
    noSubscribe,
    () => (/mac|iphone|ipad/i.test(navigator.userAgent) ? "⌘ K" : "Ctrl K"),
    () => "Ctrl K",
  );
  const { query, status, items, signedIn, listed, retry } = useCatalogSearch(
    q,
    debounceMs,
  );
  const [added, setAdded] = useState<ReadonlySet<number>>(new Set());
  const [failed, setFailed] = useState(false);
  const canAdd = (m: MediaCard) =>
    signedIn && !listed.includes(m.id) && !added.has(m.id);

  // Planning only: an entry already on the list is never touched from here.
  const addToPlanning = async (m: MediaCard) => {
    setFailed(false);
    try {
      const result = await changeListEntry({
        mediaId: m.id,
        change: { type: "status", status: "planning" },
      });
      if (result.ok) setAdded((prev) => new Set(prev).add(m.id));
      else setFailed(true);
    } catch (err) {
      console.error("palette add failed", err);
      setFailed(true);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey)) return;
      // The desktop shell hides the web header's palette and shows its own: only the visible one answers.
      if (!trigger.current?.checkVisibility()) return;
      e.preventDefault();
      if (dialog.current?.open) dialog.current.close();
      else dialog.current?.showModal();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // The "all results" row follows the kind of the top result (docs/plan/06).
  const seeAll = browseHref(query, items[0]?.kind ?? "anime");
  const hrefs = [...items.map(mediaPath), ...(items.length ? [seeAll] : [])];
  const optionId = (i: number) => `${listId}-${String(i)}`;

  const go = (href: string) => {
    dialog.current?.close();
    router.push(href);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!hrefs.length) return;
      const last = hrefs.length - 1;
      // From "nothing active", Down opens the first row and Up the last one.
      setActive((a) =>
        e.key === "ArrowDown" ? (a >= last ? 0 : a + 1) : a <= 0 ? last : a - 1,
      );
    } else if (e.key === "Enter" && query) {
      e.preventDefault();
      const hit = items[active];
      if (e.shiftKey && hit && canAdd(hit)) void addToPlanning(hit);
      else go(hrefs[active] ?? seeAll);
    }
  };

  const summary =
    status === "ready"
      ? items.length
        ? `${String(items.length)} results`
        : "No results"
      : status === "loading"
        ? "Searching"
        : "";
  const groups = (["anime", "manga"] as const).map((kind) => ({
    kind,
    rows: items.flatMap((m, i) => (m.kind === kind ? [{ m, i }] : [])),
  }));

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        className={triggerClassName}
      >
        <SearchIcon className="size-4" />
        <span className="hidden lg:inline">Search</span>
        <kbd className="text-ink-subtle hidden text-xs lg:inline">
          {shortcut}
        </kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Search titles"
        onClose={() => {
          setQ("");
          setActive(-1);
          setAdded(new Set());
          setFailed(false);
        }}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
        className="bg-surface-3 text-ink border-hairline-strong fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none flex-col overscroll-contain border p-0 backdrop:bg-semantic-overlay open:flex md:inset-x-0 md:top-[10vh] md:bottom-auto md:mx-auto md:h-auto md:max-h-[70vh] md:max-w-2xl md:rounded-lg"
      >
        <div className="border-hairline focus-within:outline-focus-ring flex items-center gap-2 border-b px-3 focus-within:outline-2 -outline-offset-2 md:rounded-t-lg">
          <SearchIcon className="text-ink-subtle size-4 shrink-0" />
          <input
            type="search"
            role="combobox"
            aria-label="Search anime and manga"
            aria-expanded={hrefs.length > 0}
            aria-controls={listId}
            aria-activedescendant={active >= 0 ? optionId(active) : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            // The route refuses longer queries; past it the palette would report an outage.
            maxLength={config.search.maxQueryLength}
            placeholder="Search anime and manga"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(-1);
            }}
            onKeyDown={onKeyDown}
            className="placeholder:text-ink-subtle min-h-14 min-w-0 flex-1 bg-transparent outline-none! [&::-webkit-search-cancel-button]:hidden"
          />
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close search"
            className="hover:bg-surface-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-md"
          >
            <CloseIcon className="size-4" />
          </button>
        </div>
        <p role="status" className="sr-only">
          {failed ? "Couldn't add to your list" : summary}
        </p>
        <div
          id={listId}
          role="listbox"
          aria-label="Results"
          aria-busy={status === "loading"}
          className="min-h-0 flex-1 overflow-y-auto p-2"
        >
          {groups.map(
            ({ kind, rows }) =>
              rows.length > 0 && (
                <div key={kind} role="group" aria-label={KIND_LABEL[kind]}>
                  <p
                    aria-hidden
                    className="text-ink-subtle px-2 pt-2 pb-1 text-xs"
                  >
                    {KIND_LABEL[kind]}
                  </p>
                  {rows.map(({ m, i }) => (
                    <Option
                      key={m.id}
                      id={optionId(i)}
                      href={hrefs[i] ?? ""}
                      active={i === active}
                      onPick={() => dialog.current?.close()}
                      onHover={() => {
                        setActive(i);
                      }}
                      action={
                        signedIn && (
                          <AddButton
                            title={displayTitle(m)}
                            added={added.has(m.id)}
                            listed={listed.includes(m.id)}
                            onAdd={() => void addToPlanning(m)}
                          />
                        )
                      }
                    >
                      <MediaCompact media={m} />
                    </Option>
                  ))}
                </div>
              ),
          )}
          {items.length > 0 && (
            <Option
              id={optionId(items.length)}
              href={seeAll}
              active={active === items.length}
              onPick={() => dialog.current?.close()}
              onHover={() => {
                setActive(items.length);
              }}
            >
              <span className="min-h-10 flex-1 py-2 text-sm">
                See all results for “{query}”
              </span>
            </Option>
          )}
          {signedIn && items.length > 0 && (
            <p className="text-ink-subtle px-3 pt-2 pb-1 text-xs">
              Enter opens · Shift+Enter adds to Planning
            </p>
          )}
          <Empty
            status={status}
            query={query}
            retry={retry}
            hasItems={items.length > 0}
          />
        </div>
      </dialog>
    </>
  );
}

function Option({
  id,
  href,
  active,
  onPick,
  onHover,
  action,
  children,
}: {
  id: string;
  href: string;
  active: boolean;
  onPick: () => void;
  onHover: () => void;
  /** A button beside the link (a button can't nest inside it). */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      role="presentation"
      className={cx("flex items-center rounded-md", active && "bg-surface-2")}
    >
      <Link
        id={id}
        href={href}
        role="option"
        aria-selected={active}
        tabIndex={-1}
        onClick={onPick}
        onMouseMove={onHover}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-2"
      >
        {children}
        {/* The mark that says which row Enter opens: the fill alone is not enough (DESIGN.md, Selection). */}
        <ReturnIcon
          aria-hidden
          className={cx(
            "text-ink-muted size-4 shrink-0",
            !active && "invisible",
          )}
        />
      </Link>
      {action}
    </div>
  );
}

/** Add to Planning from the palette (Shift+Enter does the same); a title already listed shows a mark. */
function AddButton({
  title,
  added,
  listed,
  onAdd,
}: {
  title: string;
  added: boolean;
  listed: boolean;
  onAdd: () => void;
}) {
  if (added || listed)
    return (
      <span
        role="img"
        aria-label={added ? "Added to Planning" : "On your list"}
        className="text-ink-muted grid size-11 shrink-0 place-items-center"
      >
        <CheckIcon className="size-4" />
      </span>
    );
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={onAdd}
      aria-label={`Add ${title} to Planning`}
      className="hover:bg-surface-3 text-ink-muted grid size-11 shrink-0 place-items-center rounded-md"
    >
      <PlusIcon className="size-4" />
    </button>
  );
}

function Empty({
  status,
  query,
  retry,
  hasItems,
}: {
  status: "idle" | "loading" | "ready" | "error";
  query: string;
  retry: () => void;
  hasItems: boolean;
}) {
  if (status === "idle")
    return (
      <p className="text-ink-muted px-3 py-6 text-sm">
        Search anime and manga by title. Typos are fine.
      </p>
    );
  if (status === "loading" && !hasItems)
    return <p className="text-ink-muted px-3 py-6 text-sm">Searching…</p>;
  if (status === "error")
    return (
      <div role="alert" className="px-3 py-6 text-sm">
        <p>Search is unavailable right now.</p>
        <button
          type="button"
          onClick={retry}
          className="border-border-control mt-3 inline-flex min-h-11 items-center rounded-md border px-4 font-medium"
        >
          Try again
        </button>
      </div>
    );
  if (status === "ready" && !hasItems)
    return (
      <div className="px-3 py-6 text-sm">
        <p className="font-medium">Nothing matches “{query}”</p>
        <p className="text-ink-muted mt-1">Try another spelling.</p>
      </div>
    );
  return null;
}

const browseHref = (q: string, kind: "anime" | "manga") =>
  `/browse?${browseQueryString({ kind, q, format: [], genre: [], status: [], sort: "popularity" })}`;
