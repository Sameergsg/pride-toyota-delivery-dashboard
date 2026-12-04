import { useMemo } from 'react';
import type { VehicleRow } from '../types';
import { DEFAULT_LOCATION, LOCATIONS } from '../config/locations';

interface Props {
  rows: VehicleRow[];
  selected: Set<string>;
  onToggle: (name: string) => void;
  /** Locations that failed to load (name → reason). */
  errors?: Record<string, string>;
}

/**
 * Top-of-dashboard location filter. Works like the KPI filters, not like
 * exclusive tabs: each location is an independent toggle, so selecting
 * both shows combined stock. At least one stays selected (the app's
 * toggle handler refuses to clear the last one).
 */
export function LocationSwitcher({ rows, selected, onToggle, errors }: Props) {
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) {
      const loc = r.location ?? DEFAULT_LOCATION;
      m.set(loc, (m.get(loc) ?? 0) + 1);
    }
    return m;
  }, [rows]);

  const visible = LOCATIONS.filter((l) => l.shareUrl || counts.has(l.name));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] font-display font-semibold uppercase tracking-widest text-text-muted mr-1">
        Location
      </span>
      {visible.map((loc) => {
        const active = selected.has(loc.name);
        const count = counts.get(loc.name) ?? 0;
        const error = errors?.[loc.name];
        return (
          <button
            key={loc.name}
            type="button"
            onClick={() => onToggle(loc.name)}
            aria-pressed={active}
            title={error ? `${loc.name}: ${error}` : undefined}
            className={`flex items-center gap-2 rounded-md border px-4 py-2 font-display text-sm font-semibold uppercase tracking-wider transition-all duration-150 ${
              active
                ? 'glass-panel glow-ring border-toyota-red/60 text-text-primary'
                : 'bg-bg-raised border-border-steel text-text-muted hover:text-text-primary hover:border-toyota-red/40'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                error ? 'bg-signal-amber' : active ? 'bg-toyota-red pulse-dot' : 'bg-text-muted/50'
              }`}
            />
            {loc.name}
            <span className="text-xs font-normal tabular-nums text-text-secondary">{count}</span>
            {error && <span className="text-signal-amber text-xs">⚠</span>}
          </button>
        );
      })}
      <span className="text-[11px] text-text-muted ml-1">
        {selected.size > 1 ? 'Combined view' : 'Select both for combined stock'}
      </span>
    </div>
  );
}
