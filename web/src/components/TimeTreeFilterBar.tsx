import React, { useMemo } from 'react';
import { Calendar, Sparkles, StickyNote, X, Clock } from 'lucide-react';
import type { TrackCell, TrackMemoryEntry } from '../types';
import { normalizeTrackKey } from '../db/banditaDb';

export type TimeAxisMode = 'added' | 'heard';

export interface TimeTreeFilterState {
  axis: TimeAxisMode;
  year: number | null;
  month: number | null; // 1..12
  onlyLingered: boolean;
  onlyWithNotes: boolean;
}

interface TimeTreeFilterBarProps {
  tracks: TrackCell[];
  memoryMap: Map<string, TrackMemoryEntry>;
  filter: TimeTreeFilterState;
  onChange: (next: TimeTreeFilterState) => void;
}

const MONTH_SHORT_RU = [
  '',
  'Янв',
  'Фев',
  'Мар',
  'Апр',
  'Май',
  'Июн',
  'Июл',
  'Авг',
  'Сен',
  'Окт',
  'Ноя',
  'Дек',
];

function getSeasonEmoji(month: number): string {
  if (month >= 6 && month <= 8) return '☀️';
  if (month >= 9 && month <= 11) return '🍂';
  if (month === 12 || month <= 2) return '❄️';
  return '🌱';
}

export function getTrackEffectiveDate(
  track: TrackCell,
  mem: TrackMemoryEntry | undefined
): Date | null {
  const ts = mem?.likedAt || mem?.savedAt || track.addedAt;
  if (!ts || !Number.isFinite(ts) || ts <= 0) return null;
  const d = new Date(ts);
  if (isNaN(d.getTime())) return null;
  return d;
}

export function getTrackActiveMonthKeys(
  track: TrackCell,
  mem: TrackMemoryEntry | undefined
): string[] {
  const set = new Set<string>(mem?.activeMonths || []);
  if (track.lastPlayedAt && Number.isFinite(track.lastPlayedAt) && track.lastPlayedAt > 0) {
    const d = new Date(track.lastPlayedAt);
    if (!isNaN(d.getTime())) {
      set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
  }
  return Array.from(set);
}

export function filterTracksByTimeTree(
  tracks: TrackCell[],
  memoryMap: Map<string, TrackMemoryEntry>,
  filter: TimeTreeFilterState
): TrackCell[] {
  const hasAny =
    filter.year !== null ||
    filter.month !== null ||
    filter.onlyLingered ||
    filter.onlyWithNotes;
  if (!hasAny) return tracks;

  return tracks.filter((track) => {
    const key = normalizeTrackKey(track.artist, track.title);
    const mem = memoryMap.get(key);

    if (filter.onlyWithNotes && (!mem?.note || !mem.note.trim())) {
      return false;
    }

    if (filter.onlyLingered) {
      const months = getTrackActiveMonthKeys(track, mem);
      if (months.length < 2) return false;
    }

    if (filter.year !== null || filter.month !== null) {
      if (filter.axis === 'heard') {
        const months = getTrackActiveMonthKeys(track, mem);
        if (months.length === 0) return false;
        const matched = months.some((mk) => {
          const [yStr, mStr] = mk.split('-');
          const y = Number(yStr);
          const m = Number(mStr);
          if (filter.year !== null && y !== filter.year) return false;
          if (filter.month !== null && m !== filter.month) return false;
          return true;
        });
        if (!matched) return false;
      } else {
        const d = getTrackEffectiveDate(track, mem);
        if (!d) return false;
        if (filter.year !== null && d.getFullYear() !== filter.year) return false;
        if (filter.month !== null && d.getMonth() + 1 !== filter.month) return false;
      }
    }

    return true;
  });
}

export const TimeTreeFilterBar: React.FC<TimeTreeFilterBarProps> = React.memo(
  function TimeTreeFilterBar({ tracks, memoryMap, filter, onChange }) {
    const treeStats = useMemo(() => {
      const yearCounts = new Map<number, number>();
      const monthCountsByYear = new Map<number, Map<number, number>>();
      let lingeredCount = 0;
      let notesCount = 0;

      for (let i = 0; i < tracks.length; i++) {
        const t = tracks[i];
        const key = normalizeTrackKey(t.artist, t.title);
        const mem = memoryMap.get(key);

        if (mem?.note && mem.note.trim()) notesCount++;
        const activeMonths = getTrackActiveMonthKeys(t, mem);
        if (activeMonths.length >= 2) lingeredCount++;

        if (filter.axis === 'heard') {
          const seenYears = new Set<number>();
          for (const mk of activeMonths) {
            const [yStr, mStr] = mk.split('-');
            const y = Number(yStr);
            const m = Number(mStr);
            if (!y || !m) continue;
            if (!seenYears.has(y)) {
              seenYears.add(y);
              yearCounts.set(y, (yearCounts.get(y) || 0) + 1);
            }
            if (!monthCountsByYear.has(y)) monthCountsByYear.set(y, new Map());
            const mMap = monthCountsByYear.get(y)!;
            mMap.set(m, (mMap.get(m) || 0) + 1);
          }
        } else {
          const d = getTrackEffectiveDate(t, mem);
          if (!d) continue;
          const y = d.getFullYear();
          const m = d.getMonth() + 1;
          yearCounts.set(y, (yearCounts.get(y) || 0) + 1);
          if (!monthCountsByYear.has(y)) monthCountsByYear.set(y, new Map());
          const mMap = monthCountsByYear.get(y)!;
          mMap.set(m, (mMap.get(m) || 0) + 1);
        }
      }

      const years = Array.from(yearCounts.entries())
        .sort((a, b) => b[0] - a[0])
        .map(([year, count]) => ({ year, count }));

      const activeYear =
        filter.year !== null
          ? filter.year
          : years.length === 1
          ? years[0].year
          : null;

      const monthsForActiveYear = activeYear !== null
        ? Array.from((monthCountsByYear.get(activeYear) || new Map()).entries())
            .sort((a, b) => a[0] - b[0])
            .map(([month, count]) => ({ month, count }))
        : [];

      return {
        years,
        activeYear,
        monthsForActiveYear,
        lingeredCount,
        notesCount,
      };
    }, [tracks, memoryMap, filter.axis, filter.year]);

    const hasActiveFilter =
      filter.year !== null ||
      filter.month !== null ||
      filter.onlyLingered ||
      filter.onlyWithNotes;

    if (tracks.length === 0) return null;

    return (
      <div className="rounded-2xl bg-[#111115]/90 border border-white/[0.08] p-3.5 sm:p-4 space-y-3">
        {/* Top Row: Axis Switch + Special Chips + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center flex-wrap gap-2">
            <div className="flex items-center space-x-1.5 text-xs font-bold text-[#F5F5F0]">
              <Calendar className="w-3.5 h-3.5 text-[#E8FF47]" />
              <span>Фильтр по времени</span>
            </div>

            <div className="inline-flex rounded-full bg-[#09090B] border border-white/[0.08] p-0.5 text-[11px]">
              <button
                onClick={() =>
                  onChange({
                    ...filter,
                    axis: 'added',
                    year: null,
                    month: null,
                  })
                }
                className={`px-2.5 py-1 rounded-full font-semibold transition-all cursor-pointer ${
                  filter.axis === 'added'
                    ? 'bg-[#E8FF47] text-[#09090B]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                По дате лайка / добавления
              </button>
              <button
                onClick={() =>
                  onChange({
                    ...filter,
                    axis: 'heard',
                    year: null,
                    month: null,
                  })
                }
                className={`px-2.5 py-1 rounded-full font-semibold transition-all cursor-pointer flex items-center space-x-1 ${
                  filter.axis === 'heard'
                    ? 'bg-[#00E5FF] text-[#09090B]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Clock className="w-3 h-3" />
                <span>По прослушиваниям</span>
              </button>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-1.5">
            {treeStats.lingeredCount > 0 && (
              <button
                onClick={() =>
                  onChange({ ...filter, onlyLingered: !filter.onlyLingered })
                }
                className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                  filter.onlyLingered
                    ? 'bg-emerald-400/20 border-emerald-400/50 text-emerald-300'
                    : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-emerald-300'
                }`}
                title="Треки, к которым вы возвращались в 2 и более разных месяцах"
              >
                <Sparkles className="w-3 h-3" />
                <span>Прижились ({treeStats.lingeredCount})</span>
              </button>
            )}

            {treeStats.notesCount > 0 && (
              <button
                onClick={() =>
                  onChange({ ...filter, onlyWithNotes: !filter.onlyWithNotes })
                }
                className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                  filter.onlyWithNotes
                    ? 'bg-[#E8FF47]/20 border-[#E8FF47]/50 text-[#E8FF47]'
                    : 'bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-[#E8FF47]'
                }`}
              >
                <StickyNote className="w-3 h-3" />
                <span>С заметками ({treeStats.notesCount})</span>
              </button>
            )}

            {hasActiveFilter && (
              <button
                onClick={() =>
                  onChange({
                    axis: filter.axis,
                    year: null,
                    month: null,
                    onlyLingered: false,
                    onlyWithNotes: false,
                  })
                }
                className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-500/15 border border-rose-500/35 text-rose-300 hover:bg-rose-500/25 cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Сбросить</span>
              </button>
            )}
          </div>
        </div>

        {/* Years Branch */}
        {treeStats.years.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
              <button
                onClick={() => onChange({ ...filter, year: null, month: null })}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  filter.year === null
                    ? 'bg-white text-[#09090B]'
                    : 'bg-[#161822] text-zinc-400 hover:text-white border border-white/[0.07]'
                }`}
              >
                Все годы
              </button>
              {treeStats.years.map(({ year, count }) => {
                const isSelected = filter.year === year;
                return (
                  <button
                    key={year}
                    onClick={() =>
                      onChange({
                        ...filter,
                        year: isSelected ? null : year,
                        month: null,
                      })
                    }
                    className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center space-x-1.5 ${
                      isSelected
                        ? 'bg-[#E8FF47] text-[#09090B] shadow-sm shadow-[#E8FF47]/20'
                        : 'bg-[#161822] text-zinc-300 hover:text-white border border-white/[0.07] hover:border-[#E8FF47]/30'
                    }`}
                  >
                    <span>{year}</span>
                    <span className="font-mono-tabular text-[10px] opacity-75">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Months Branch */}
            {treeStats.monthsForActiveYear.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-0.5 pl-1 border-l-2 border-[#E8FF47]/30 ml-1">
                <button
                  onClick={() =>
                    onChange({
                      ...filter,
                      year: treeStats.activeYear,
                      month: null,
                    })
                  }
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    filter.month === null
                      ? 'bg-white/15 text-white border border-white/20'
                      : 'bg-white/[0.03] text-zinc-400 hover:text-white border border-white/[0.06]'
                  }`}
                >
                  Весь {treeStats.activeYear}
                </button>
                {treeStats.monthsForActiveYear.map(({ month, count }) => {
                  const isSelected =
                    filter.year === treeStats.activeYear && filter.month === month;
                  return (
                    <button
                      key={month}
                      onClick={() =>
                        onChange({
                          ...filter,
                          year: treeStats.activeYear,
                          month: isSelected ? null : month,
                        })
                      }
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center space-x-1 ${
                        isSelected
                          ? 'bg-rose-500 text-white shadow-sm shadow-rose-500/25'
                          : 'bg-white/[0.04] text-zinc-300 hover:bg-white/[0.09] hover:text-white border border-white/[0.06]'
                      }`}
                    >
                      <span>{getSeasonEmoji(month)}</span>
                      <span>{MONTH_SHORT_RU[month]}</span>
                      <span className="font-mono-tabular text-[10px] opacity-75">
                        ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-zinc-500">
            {filter.axis === 'heard'
              ? 'Пока нет отметок прослушивания по месяцам — послушайте несколько треков, и дерево начнёт заполняться.'
              : 'Нет треков с датами добавления.'}
          </p>
        )}
      </div>
    );
  }
);
