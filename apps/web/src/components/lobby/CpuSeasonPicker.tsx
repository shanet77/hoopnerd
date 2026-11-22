"use client";

import React from "react";

interface SeasonPreset {
  label: string;
  min: number | undefined;
  max: number | undefined;
}

const SEASON_PRESETS: SeasonPreset[] = [
  { label: "All Time", min: undefined, max: undefined },
  { label: "80s", min: 1980, max: 1989 },
  { label: "90s", min: 1990, max: 1999 },
  { label: "2000s", min: 2000, max: 2009 },
  { label: "2010s", min: 2010, max: 2019 },
  { label: "2020s", min: 2020, max: 2026 },
];

interface CpuSeasonPickerProps {
  minYear?: number;
  maxYear?: number;
  loading?: boolean;
  seasonYearMin?: number;
  seasonYearMax?: number;
  onChange: (min: number | undefined, max: number | undefined) => void;
}

export function CpuSeasonPicker({
  minYear,
  maxYear,
  loading = false,
  seasonYearMin,
  seasonYearMax,
  onChange,
}: CpuSeasonPickerProps) {
  const isPresetActive = (preset: SeasonPreset) =>
    seasonYearMin === preset.min && seasonYearMax === preset.max;

  return (
    <div
      className="space-y-3"
      role="group"
      aria-labelledby="season-picker-label"
    >
      <span
        id="season-picker-label"
        className="text-sm font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wide"
      >
        Season
      </span>

      <div className="flex flex-wrap gap-2">
        {SEASON_PRESETS.map((preset) => {
          const active = isPresetActive(preset);
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => onChange(preset.min, preset.max)}
              disabled={loading}
              aria-pressed={active}
              className={`
                min-h-11 sm:min-h-9 px-4 py-2 text-xs font-bold rounded-md transition-all duration-150
                ${
                  active
                    ? "bg-brand-600 text-white"
                    : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 hover:text-gray-700 dark:hover:text-gray-200"
                }
                disabled:opacity-40 disabled:cursor-not-allowed
              `}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <div className="flex gap-2 items-end">
        <div className="flex-1 space-y-1">
          <label
            htmlFor="season-year-min"
            className="block text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400"
          >
            From
          </label>
          <input
            id="season-year-min"
            type="number"
            min={minYear}
            max={maxYear}
            value={seasonYearMin ?? ""}
            onChange={(e) => {
              const val = e.target.value;
              onChange(val === "" ? undefined : Number(val), seasonYearMax);
            }}
            disabled={loading}
            placeholder={minYear?.toString()}
            className="w-full px-3 py-2 bg-gray-100/60 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md text-gray-800 dark:text-gray-100 text-sm transition-all duration-200 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:border-brand-400 dark:focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 dark:focus-visible:ring-brand-700 focus-visible:ring-offset-1 disabled:bg-gray-100 dark:disabled:bg-gray-800 disabled:cursor-not-allowed"
          />
        </div>
        <span
          className="pb-2 text-gray-600 dark:text-gray-400 font-bold text-sm"
          aria-hidden="true"
        >
          –
        </span>
        <div className="flex-1 space-y-1">
          <label
            htmlFor="season-year-max"
            className="block text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400"
          >
            To
          </label>
          <input
            id="season-year-max"
            type="number"
            min={minYear}
            max={maxYear}
            value={seasonYearMax ?? ""}
            onChange={(e) => {
              const val = e.target.value;
              onChange(seasonYearMin, val === "" ? undefined : Number(val));
            }}
            disabled={loading}
            placeholder={maxYear?.toString()}
            className="w-full px-3 py-2 bg-gray-100/60 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md text-gray-800 dark:text-gray-100 text-sm transition-all duration-200 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:border-brand-400 dark:focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 dark:focus-visible:ring-brand-700 focus-visible:ring-offset-1 disabled:bg-gray-100 dark:disabled:bg-gray-800 disabled:cursor-not-allowed"
          />
        </div>
      </div>
    </div>
  );
}
