"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChipChoice } from "@/components/ui/chip";
import { PlayIcon } from "@/components/ui/icons";
import type { MediaVideo } from "@/server/db/schema";

const YOUTUBE_ORIGIN = "https://www.youtube-nocookie.com";
// The player ignores commands until the parent says it is listening; it answers once it is (iframe_api does the same).
const HANDSHAKE_MS = 250;

/**
 * The anime's PVs (MAL's, else AniList's trailer). The player is not loaded until the click; the poster is
 * the video's own YouTube thumbnail, fetched by our /_next/image (the visitor never contacts Google on page
 * view). Ids were validated at import (providers/shared.ts). With several PVs, chips pick one; after the
 * first play a pick plays at once. Hiding the browser tab pauses the video (or unloads it, if the player
 * isn't ready for commands yet); leaving the page unloads it.
 */
export function Trailer({
  videos,
  title,
}: {
  videos: MediaVideo[];
  title: string;
}) {
  const [playing, setPlaying] = useState(false);
  const [index, setIndex] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const post = (message: object) => {
    frame.current?.contentWindow?.postMessage(
      JSON.stringify(message),
      YOUTUBE_ORIGIN,
    );
  };
  // cacheComponents keeps a left page mounted under <Activity> (display: none): the iframe would play on.
  useLayoutEffect(
    () => () => {
      setPlaying(false);
    },
    [],
  );
  const video = videos[index] ?? videos[0];
  const videoId = video?.youtubeId;
  useEffect(() => {
    if (!playing || !videoId) return;
    ready.current = false;
    const hello = setInterval(() => {
      post({ event: "listening", id: videoId });
    }, HANDSHAKE_MS);
    const answer = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      ready.current = true;
      clearInterval(hello);
    };
    const hide = () => {
      if (!document.hidden) return;
      if (ready.current)
        post({ event: "command", func: "pauseVideo", args: "" });
      else setPlaying(false);
    };
    window.addEventListener("message", answer);
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearInterval(hello);
      window.removeEventListener("message", answer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [playing, videoId]);
  if (!video || !videoId) return null;
  const label = `${video.title} for ${title}`;
  return (
    <div className="grid max-w-2xl gap-2">
      {videos.length > 1 && (
        <ChipChoice
          label="Video"
          items={videos.map((v, i) => ({ id: String(i), label: v.title }))}
          value={String(index)}
          onValueChange={(id) => {
            setIndex(Number(id));
          }}
        />
      )}
      <div className="bg-surface-2 relative aspect-video overflow-hidden rounded-lg">
        {playing ? (
          <iframe
            key={videoId}
            ref={frame}
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`}
            title={label}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setPlaying(true);
            }}
            aria-label={`Play ${label}`}
            className="group absolute inset-0 grid place-items-center"
          >
            {/* hqdefault is 4:3 with bars; object-cover in the 16:9 box crops exactly to the picture. */}
            <Image
              src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
              alt=""
              fill
              sizes="(min-width:640px) 320px, 100vw"
              className="object-cover"
            />
            <span className="bg-scrim text-on-scrim relative grid size-14 place-items-center rounded-full transition-transform duration-150 group-hover:scale-105 motion-reduce:transition-none">
              <PlayIcon className="size-6" />
            </span>
          </button>
        )}
      </div>
      <a
        href={`https://www.youtube.com/watch?v=${videoId}`}
        target="_blank"
        rel="noopener noreferrer"
        className="text-link inline-flex w-fit min-h-11 items-center text-sm underline-offset-4 hover:underline"
      >
        Watch on YouTube
      </a>
    </div>
  );
}
