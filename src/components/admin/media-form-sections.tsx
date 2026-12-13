"use client";

import Image from "next/image";
import { useState } from "react";
import {
  FORMAT_LABEL,
  SEASON_LABEL,
  STATUS_LABEL,
} from "@/components/media/labels";
import { TextField } from "@/components/ui/text-field";
import { allowedImageUrl, type MediaField } from "@/server/admin/media/input";
import { FORMATS, SEASONS, STATUSES } from "@/server/catalog/browse-query";
import { FieldGroup, SelectField } from "./fields";

// The media form's Release, Counts and Images groups (media-form.tsx holds the rest).

export interface MediaFormValues {
  id?: number;
  kind: "anime" | "manga";
  titleRomaji: string;
  titleEnglish: string | null;
  titleNative: string | null;
  synonyms: string[];
  format: string | null;
  status: string | null;
  season: string | null;
  seasonYear: number | null;
  startDate: string | null;
  endDate: string | null;
  startYear: number | null;
  episodes: number | null;
  durationMin: number | null;
  chapters: number | null;
  volumes: number | null;
  genreIds: number[];
  synopsis: string | null;
  coverUrl: string | null;
  bannerUrl: string | null;
  isNsfw: boolean;
}

export type FieldError = (field: MediaField) => string | undefined;

export const str = (v: string | number | null | undefined) =>
  v == null ? "" : String(v);
const NONE = { value: "", label: "—" };
const options = (values: readonly string[], labels: Record<string, string>) => [
  NONE,
  ...values.map((v) => ({ value: v, label: labels[v] ?? v })),
];

export function ReleaseFields({
  initial,
  kind,
  err,
}: {
  initial: MediaFormValues;
  kind: "anime" | "manga";
  err: FieldError;
}) {
  const anime = kind === "anime";
  return (
    <>
      <FieldGroup title="Release" className="sm:grid-cols-2">
        <SelectField
          label="Format"
          name="format"
          defaultValue={str(initial.format)}
          options={options(FORMATS[kind], FORMAT_LABEL)}
          error={err("format")}
        />
        <SelectField
          label="Status"
          name="status"
          defaultValue={str(initial.status)}
          options={options(STATUSES, STATUS_LABEL)}
          error={err("status")}
        />
        {anime && (
          <>
            <SelectField
              label="Season"
              name="season"
              defaultValue={str(initial.season)}
              options={options(SEASONS, SEASON_LABEL)}
              error={err("season")}
            />
            <TextField
              label="Season year"
              name="seasonYear"
              inputMode="numeric"
              defaultValue={str(initial.seasonYear)}
              error={err("seasonYear")}
            />
          </>
        )}
        <TextField
          label="Start date"
          name="startDate"
          type="date"
          defaultValue={str(initial.startDate)}
          error={err("startDate")}
        />
        <TextField
          label="End date"
          name="endDate"
          type="date"
          defaultValue={str(initial.endDate)}
          error={err("endDate")}
        />
        <TextField
          label="Year"
          name="startYear"
          inputMode="numeric"
          hint="Only when there's no exact start date."
          defaultValue={str(initial.startYear)}
          error={err("startYear")}
        />
      </FieldGroup>

      <FieldGroup title="Counts" className="sm:grid-cols-2">
        {anime ? (
          <>
            <TextField
              label="Episodes"
              name="episodes"
              inputMode="numeric"
              defaultValue={str(initial.episodes)}
              error={err("episodes")}
            />
            <TextField
              label="Minutes per episode"
              name="durationMin"
              inputMode="numeric"
              defaultValue={str(initial.durationMin)}
              error={err("durationMin")}
            />
          </>
        ) : (
          <>
            <TextField
              label="Chapters"
              name="chapters"
              inputMode="numeric"
              defaultValue={str(initial.chapters)}
              error={err("chapters")}
            />
            <TextField
              label="Volumes"
              name="volumes"
              inputMode="numeric"
              defaultValue={str(initial.volumes)}
              error={err("volumes")}
            />
          </>
        )}
      </FieldGroup>
    </>
  );
}

export function ImageFields({
  initial,
  err,
}: {
  initial: MediaFormValues;
  err: FieldError;
}) {
  const [cover, setCover] = useState(str(initial.coverUrl));
  return (
    <FieldGroup title="Images">
      <div className="grid gap-4 sm:grid-cols-[1fr_120px] sm:items-start">
        <TextField
          label="Cover URL"
          name="coverUrl"
          type="url"
          value={cover}
          onChange={(e) => {
            setCover(e.target.value);
          }}
          error={err("coverUrl")}
        />
        <div className="bg-surface-2 relative aspect-[2/3] w-24 overflow-hidden rounded-[6px] sm:w-[120px]">
          {allowedImageUrl(cover) && (
            <Image
              src={cover}
              alt="Cover preview"
              fill
              sizes="120px"
              className="object-cover"
            />
          )}
        </div>
      </div>
      <TextField
        label="Banner URL"
        name="bannerUrl"
        type="url"
        defaultValue={str(initial.bannerUrl)}
        error={err("bannerUrl")}
      />
    </FieldGroup>
  );
}
