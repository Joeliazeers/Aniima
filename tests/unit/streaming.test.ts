import { describe, expect, it } from "vitest";
import type { StreamingLink } from "@/server/db/schema";
import {
  regionFromAcceptLanguage,
  watchOptions,
} from "@/server/catalog/streaming";

const link = (site: string): StreamingLink => ({
  site,
  url: `https://${site.replace(/\W/g, "").toLowerCase()}.example/title`,
  icon: null,
  color: null,
});
const keys = (links: StreamingLink[], region: string | null) =>
  watchOptions(links, "Frieren", region).map((o) => o.key);

describe("watchOptions", () => {
  const links = [
    "Hulu",
    "Adult Swim",
    "Bilibili TV",
    "Netflix",
    "iQIYI",
    "Crunchyroll",
    "Youku",
  ].map(link);

  it("shows only whitelisted services, in the configured order", () => {
    expect(keys(links, "ID")).toEqual([
      "Netflix",
      "Crunchyroll",
      "Bilibili TV",
      "iQ",
    ]);
  });

  it("drops services that aren't offered in the viewer's region", () => {
    expect(keys(links, "US")).toEqual(["Netflix", "Crunchyroll", "Hulu"]);
    expect(keys(links, "JP")).toEqual(["Netflix", "Crunchyroll", "Hulu"]);
  });

  it("an unknown region gets only the services offered everywhere", () => {
    expect(keys(links, null)).toEqual(["Netflix", "Crunchyroll"]);
  });

  it("merges a service AniList spells two ways into one tile", () => {
    expect(
      keys([link("Prime Video"), link("Amazon Prime Video")], "ID"),
    ).toEqual(["Amazon Prime Video"]);
  });

  it("adds Muse and Ani-One searches only in their regions and only for a title on YouTube", () => {
    const onYoutube = [link("YouTube")];
    expect(keys(onYoutube, "ID")).toEqual(["YouTube", "muse", "ani-one"]);
    expect(keys(onYoutube, "US")).toEqual(["YouTube"]);
    expect(keys([link("Netflix")], "ID")).toEqual(["Netflix"]);
    const [, muse] = watchOptions(onYoutube, "Sousou no Frieren: 2", "ID");
    expect(muse?.url).toBe(
      "https://www.youtube.com/@MuseAsia/search?query=Sousou%20no%20Frieren%3A%202",
    );
  });

  it("is empty without links", () => {
    expect(keys([], "ID")).toEqual([]);
    expect(watchOptions(null, "x", "ID")).toEqual([]);
  });
});

describe("regionFromAcceptLanguage", () => {
  it("takes the first tag that carries a region", () => {
    expect(regionFromAcceptLanguage("id-ID,id;q=0.9,en-US;q=0.8")).toBe("ID");
    expect(regionFromAcceptLanguage("en,fr-FR;q=0.8")).toBe("FR");
  });
  it("is null when no tag has one", () => {
    expect(regionFromAcceptLanguage("en,id;q=0.8")).toBeNull();
    expect(regionFromAcceptLanguage(null)).toBeNull();
    expect(regionFromAcceptLanguage("zh-Hans-CN")).toBeNull();
  });
});
