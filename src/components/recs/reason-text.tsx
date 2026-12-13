import type { Reason, RecKind } from "@/server/recs/service";

// Words for a stored reason (docs/plan/05 step 5). DESIGN.md: the named part in ink at weight 500.

const MONTHS_PER_YEAR = 12;

function since(months: number) {
  if (months < MONTHS_PER_YEAR)
    return `${String(months)} month${months === 1 ? "" : "s"}`;
  const years = Math.floor(months / MONTHS_PER_YEAR);
  return `${String(years)} year${years === 1 ? "" : "s"}`;
}

/** [before, named, after]: every reason names at most one thing. */
function reasonParts(r: Reason, kind: RecKind): [string, string, string] {
  switch (r.kind) {
    case "rated":
      return ["Because you rated ", r.title, ` ${String(r.score)}`];
    case "creator":
      return [
        "From ",
        r.name,
        `, who ${kind === "anime" ? "made" : "wrote"} ${String(r.count)} of your favorites`,
      ];
    case "genres":
      return [
        r.source === "picked" ? "Matches your picks: " : "Fits your taste: ",
        r.names.join(", "),
        "",
      ];
    case "plan":
      return ["On your plan list", "", ""];
    case "score":
      return ["Highly rated: ", r.score.toFixed(2), ""];
    case "surprise":
      return ["Surprise pick · rated ", r.score.toFixed(2), ""];
    case "sequel":
      return [
        "",
        r.title,
        ` is ${kind === "anime" ? "coming" : "coming out"}: refresh your memory`,
      ];
    case "own":
      return ["You rated it ", String(r.score), ""];
    case "since":
      return ["Finished ", since(r.months), " ago"];
  }
}

export function ReasonText({
  reason,
  kind,
}: {
  reason: Reason;
  kind: RecKind;
}) {
  const [before, named, after] = reasonParts(reason, kind);
  return (
    <>
      {before}
      {named && <span className="text-ink font-medium">{named}</span>}
      {after}
    </>
  );
}

/** Plain text, for `title` attributes. */
export const reasonString = (reason: Reason, kind: RecKind) =>
  reasonParts(reason, kind).join("");
