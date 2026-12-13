"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, type ReactNode } from "react";
import { useIsShell } from "@/components/desktop/use-shell";
import { cx } from "@/components/ui/cx";
import { MoreIcon, PlusIcon } from "@/components/ui/icons";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { progressLimit, type ListState } from "@/server/list/rules";
import { ListEntrySheet } from "./list-entry-sheet";
import { EntryRibbon } from "./entry-ribbon";
import { unitLabel } from "./status";
import { StatusItems } from "./status-select";
import { useListFeedback } from "./list-feedback";
import { useListEntry } from "./use-list-entry";

// DESIGN.md media-card "In the user's list" + "Quick actions": a ribbon on the cover, "+1" at its right
// end, More as a scrim circle top-right. Always visible on touch; on hover or focus with a mouse.

const REVEAL =
  "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/card:opacity-100 [@media(hover:hover)]:group-focus-within/card:opacity-100 transition-opacity duration-150 motion-reduce:transition-none";

export function CardActions({
  mediaId,
  title,
  state,
  unlistedItems,
}: {
  mediaId: number;
  title: string;
  state: ListState;
  /** Extra menu items while the title isn't on the list (a rec card's "Not interested"). */
  unlistedItems?: ReactNode;
}) {
  const list = useListEntry(mediaId, title, state);
  const [editing, setEditing] = useState(false);
  const shell = useIsShell();
  const router = useRouter();
  const { notice, failed } = useListFeedback();
  // The desktop shell's right-click target: the whole card (the <li> MediaCard renders around this), and
  // its cover link (none for a custom title).
  const [card, setCard] = useState<HTMLElement | null>(null);
  const cardRef = useCallback((el: HTMLElement | null) => {
    setCard(el?.closest("li") ?? null);
  }, []);
  const link = card?.querySelector<HTMLAnchorElement>(":scope > a")?.href;
  const { entry, media } = list;
  const unit = unitLabel(media.kind);
  const limit = entry && progressLimit(entry, media);
  const canStep =
    entry?.status === "current" && (limit === null || entry.progress < limit);
  const stepUp = () => {
    if (entry) list.change({ type: "progress", progress: entry.progress + 1 });
  };

  return (
    <>
      <div
        ref={cardRef}
        className="pointer-events-none absolute inset-x-0 top-0 aspect-[2/3]"
      >
        {entry && (
          <EntryRibbon entry={entry} media={media}>
            {canStep && (
              <button
                type="button"
                aria-label={`Mark ${unit.toLowerCase()} ${String(entry.progress + 1)} of ${title} done`}
                onClick={stepUp}
                className={cx(
                  "pointer-events-auto grid h-11 shrink-0 place-items-center px-3 tabular-nums",
                  REVEAL,
                )}
              >
                <span className="bg-on-scrim/15 rounded-xs px-1.5 py-0.5">
                  +1
                </span>
              </button>
            )}
          </EntryRibbon>
        )}
        <div
          className={cx("pointer-events-auto absolute top-0 right-0", REVEAL)}
        >
          <Menu
            align="end"
            label={entry ? `More actions for ${title}` : `Add ${title} to list`}
            contextMenuOn={shell ? card : null}
            triggerClassName="grid size-11 place-items-center"
            trigger={
              <span className="bg-scrim text-on-scrim grid size-8 place-items-center rounded-full">
                {entry ? (
                  <MoreIcon className="size-4" />
                ) : (
                  <PlusIcon className="size-4" />
                )}
              </span>
            }
          >
            <StatusItems
              kind={media.kind}
              status={entry?.status ?? null}
              onStatus={(status) => {
                if (list.change({ type: "status", status }) === "needs_total")
                  setEditing(true);
              }}
              onEdit={() => {
                setEditing(true);
              }}
              onRemove={list.remove}
            />
            {!entry && unlistedItems}
            {/* docs/plan/10 Desktop interactions: the right-click menu adds +1, Open and Copy link. */}
            {shell && (canStep || link) && <MenuSeparator />}
            {shell && canStep && (
              <MenuItem
                onSelect={stepUp}
                icon={<PlusIcon className="size-4" />}
              >
                {unit} {entry.progress + 1} done
              </MenuItem>
            )}
            {shell && link && (
              <>
                <MenuItem
                  onSelect={() => {
                    router.push(new URL(link).pathname);
                  }}
                >
                  Open
                </MenuItem>
                <MenuItem
                  onSelect={() => {
                    navigator.clipboard.writeText(link).then(
                      () => {
                        notice("Link copied");
                      },
                      (error: unknown) => {
                        console.error("copy link failed", error);
                        failed("Couldn't copy the link.");
                      },
                    );
                  }}
                >
                  Copy link
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
      </div>
      {editing && (
        <ListEntrySheet
          title={title}
          list={list}
          onClose={() => {
            setEditing(false);
          }}
        />
      )}
    </>
  );
}
