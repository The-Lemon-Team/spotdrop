import { refreshGenreCalendar, getCalendarTreeSummary } from './genreCalendarService.mjs';

console.log('🌲 Building SpotDrop Genre Release Calendar (Trance, Techno, Deep House) since 2026-06...');

const started = Date.now();
const result = await refreshGenreCalendar({
  fromMonth: '2026-06',
  onProgress: (st) => {
    if (st.progress % 10 === 0 || st.progress === st.total) {
      console.log(`   [${st.progress}/${st.total}] (${st.currentGenre}) ${st.artistName || ''}`);
    }
  },
});

const elapsed = ((Date.now() - started) / 1000).toFixed(1);
console.log(`\n✅ Done in ${elapsed}s:`, result);

const summary = getCalendarTreeSummary();
for (const y of summary.years) {
  console.log(`\n📅 ${y.year} (total: ${y.totalTracks})`);
  for (const m of y.months) {
    console.log(
      `   ${m.season.emoji} ${m.monthKey} (${m.label}): Trance=${m.counts.trance}, Techno=${m.counts.techno}, Deep House=${m.counts.deep_house}`
    );
  }
}
