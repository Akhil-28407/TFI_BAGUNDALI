import { useMemo } from 'react';
import { catalogFacets } from '../lib/catalog';

export const DEFAULT_CONFIG = {
  maxPlayers: 6,
  startingPurse: 100,
  minIncrement: 1,
  timerSeconds: 20,
  movieCount: 40,
  order: 'random',
  mode: { type: 'all', values: [], classicBefore: 2000 },
  maxMoviesPerTeam: 0,
  surpriseMovies: true,
  scoring: {
    weights: { popularity: 40, rating: 30, diversity: 20, efficiency: 10 },
    blockbusterBonus: true,
    budgetChallenge: true,
  },
};

const MODES = [
  { type: 'all', label: 'All Movies', icon: '🎬', desc: 'Every era, every star' },
  { type: 'superstar', label: 'Superstar', icon: '🌟', desc: 'Only selected actors' },
  { type: 'director', label: 'Director', icon: '🎥', desc: 'Only selected directors' },
  { type: 'genre', label: 'Genre', icon: '🎭', desc: 'Only selected genres' },
  { type: 'classic', label: 'Classic Cinema', icon: '📽️', desc: 'Older Telugu films' },
];

function Num({ label, value, onChange, min, max, step = 1, suffix, hint }) {
  return (
    <div>
      <label className="label">{label}</label>
      <div className="relative">
        <input
          type="number"
          className="input pr-14"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
          onBlur={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || min)))}
        />
        {suffix && <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-sm text-white/40">{suffix}</span>}
      </div>
      {hint && <div className="mt-1 text-[11px] text-white/40">{hint}</div>}
    </div>
  );
}

function Toggle({ checked, onChange, label, desc }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 rounded-xl border border-white/10 bg-black/40 p-3 text-left">
      <div>
        <div className="text-sm font-semibold">{label}</div>
        {desc && <div className="text-xs text-white/45">{desc}</div>}
      </div>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-scarlet' : 'bg-white/15'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

export default function SettingsForm({ value, onChange, catalog, minPlayers = 2 }) {
  const facets = useMemo(() => catalogFacets(catalog), [catalog]);
  const set = (patch) => onChange({ ...value, ...patch });
  const setMode = (patch) => set({ mode: { ...value.mode, ...patch } });
  const setScoring = (patch) => set({ scoring: { ...value.scoring, ...patch } });
  const setWeight = (k, v) => setScoring({ weights: { ...value.scoring.weights, [k]: v } });

  const options = value.mode.type === 'superstar' ? facets.actors : value.mode.type === 'director' ? facets.directors : value.mode.type === 'genre' ? facets.genres : [];

  const available = useMemo(() => {
    const vals = value.mode.values.map((v) => v.toLowerCase());
    return [...catalog.values()].filter((m) => {
      if (value.mode.type === 'superstar' && vals.length) return m.leadActors.some((a) => vals.some((v) => a.toLowerCase().includes(v)));
      if (value.mode.type === 'director' && vals.length) return vals.some((v) => m.director.toLowerCase().includes(v));
      if (value.mode.type === 'genre' && vals.length) return m.genres.some((g) => vals.includes(g.toLowerCase()));
      if (value.mode.type === 'classic') return m.year < value.mode.classicBefore;
      return true;
    }).length;
  }, [catalog, value.mode]);

  const wSum = Object.values(value.scoring.weights).reduce((a, b) => a + (Number(b) || 0), 0);

  return (
    <div className="space-y-8">
      <section>
        <h3 className="mb-3 font-display text-xl tracking-wider text-gold">Auction Rules</h3>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <Num label="Max players" value={value.maxPlayers} onChange={(v) => set({ maxPlayers: v })} min={minPlayers} max={10} hint="2–10 teams" />
          <Num label="Starting purse" value={value.startingPurse} onChange={(v) => set({ startingPurse: v })} min={20} max={1000} suffix="Cr" />
          <Num label="Min bid increment" value={value.minIncrement} onChange={(v) => set({ minIncrement: v })} min={1} max={50} suffix="Cr" />
          <Num label="Bid timer" value={value.timerSeconds} onChange={(v) => set({ timerSeconds: v })} min={5} max={120} suffix="sec" />
          <Num label="Movies in auction" value={value.movieCount} onChange={(v) => set({ movieCount: v })} min={2} max={Math.max(2, catalog.size || 250)} hint={`${Math.min(available, value.movieCount || 0)} of ${available} matching`} />
          <Num label="Max movies per team" value={value.maxMoviesPerTeam} onChange={(v) => set({ maxMoviesPerTeam: v })} min={0} max={100} hint="0 = unlimited" />
        </div>
        <div className="mt-4">
          <span className="label">Movie order</span>
          <div className="grid grid-cols-2 gap-2">
            {[
              ['random', '🎲 Random', 'Shuffle the pool'],
              ['sequential', '📅 Sequential', 'Oldest to newest'],
            ].map(([k, l, d]) => (
              <button type="button" key={k} onClick={() => set({ order: k })} className={`rounded-xl border p-3 text-left transition ${value.order === k ? 'border-scarlet bg-scarlet/10' : 'border-white/10 bg-black/40 hover:border-white/25'}`}>
                <div className="font-semibold">{l}</div>
                <div className="text-xs text-white/45">{d}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section>
        <h3 className="mb-3 font-display text-xl tracking-wider text-gold">Game Mode</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {MODES.map((m) => (
            <button
              type="button"
              key={m.type}
              onClick={() => setMode({ type: m.type, values: [] })}
              className={`rounded-xl border p-3 text-left transition ${value.mode.type === m.type ? 'border-gold bg-gold/10' : 'border-white/10 bg-black/40 hover:border-white/25'}`}
            >
              <div className="text-2xl">{m.icon}</div>
              <div className="mt-1 text-sm font-semibold">{m.label}</div>
              <div className="text-[11px] text-white/45">{m.desc}</div>
            </button>
          ))}
        </div>
        {options.length > 0 && (
          <div className="mt-3 max-h-48 overflow-y-auto rounded-xl border border-white/10 bg-black/40 p-3">
            <div className="flex flex-wrap gap-1.5">
              {options.map((o) => {
                const on = value.mode.values.includes(o.name);
                return (
                  <button
                    type="button"
                    key={o.name}
                    onClick={() => setMode({ values: on ? value.mode.values.filter((v) => v !== o.name) : [...value.mode.values, o.name] })}
                    className={`rounded-full border px-3 py-1 text-xs transition ${on ? 'border-gold bg-gold text-ink' : 'border-white/10 bg-white/5 text-white/75 hover:border-white/30'}`}
                  >
                    {o.name} <span className="opacity-50">{o.count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {value.mode.type === 'classic' && (
          <div className="mt-3 max-w-xs">
            <Num label="Released before" value={value.mode.classicBefore} onChange={(v) => setMode({ classicBefore: v })} min={1960} max={2026} />
          </div>
        )}
        <div className="mt-3">
          <Toggle checked={value.surpriseMovies} onChange={(v) => set({ surpriseMovies: v })} label="🎁 Surprise Movies" desc="Some lots hide the film's identity until it is sold — only hints are shown." />
        </div>
      </section>

      <section>
        <h3 className="mb-1 font-display text-xl tracking-wider text-gold">Scoring Rules</h3>
        <p className="mb-3 text-xs text-white/45">Weights are relative ({wSum} total) — each factor is normalised to 100 points.</p>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            ['popularity', 'Popularity'],
            ['rating', 'Avg. rating'],
            ['diversity', 'Genre diversity'],
            ['efficiency', 'Budget efficiency'],
          ].map(([k, l]) => (
            <div key={k}>
              <label className="label">{l}</label>
              <input type="range" min={0} max={100} value={value.scoring.weights[k]} onChange={(e) => setWeight(k, Number(e.target.value))} className="w-full accent-[#E50914]" />
              <div className="text-sm font-semibold text-white/80">{wSum ? Math.round((value.scoring.weights[k] / wSum) * 100) : 0}%</div>
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Toggle checked={value.scoring.blockbusterBonus} onChange={(v) => setScoring({ blockbusterBonus: v })} label="🏅 Blockbuster Bonus" desc="+5 points for collections spanning 6+ genres" />
          <Toggle checked={value.scoring.budgetChallenge} onChange={(v) => setScoring({ budgetChallenge: v })} label="💰 Budget Challenge" desc="+5 points for 3+ movies while spending ≤70% of purse" />
        </div>
      </section>
    </div>
  );
}
