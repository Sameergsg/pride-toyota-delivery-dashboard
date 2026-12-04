/**
 * Reads every location's workbook directly from the browser using the
 * caller's own Graph access token — reuses the exact same worksheet-
 * detection/column-mapping/date-parsing logic as the CLI sync path
 * (scripts/workbookReader.mjs + dateParser.mjs), imported straight from
 * scripts/ since Vite bundles it fine (plain browser-safe ESM).
 *
 * Locations load in parallel and fail independently: if one workbook is
 * unreachable (no permission, network blip) the others still show, and the
 * failure is reported in `locationErrors` instead of blanking the dashboard.
 */
import { fetchWorkbookRows } from '../../scripts/workbookReader.mjs';
import type { DataFile, VehicleRow } from '../types';
import { LOCATIONS } from '../config/locations';
import { getAccessToken } from './msalAuth';

// Last successfully-read rows per location, so a transient failure during a
// background poll doesn't make a location's data vanish for 15 seconds.
const lastGood = new Map<string, VehicleRow[]>();

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function fetchLiveDataFile(): Promise<DataFile> {
  const configured = LOCATIONS.filter((l) => l.shareUrl);
  if (configured.length === 0) {
    throw new Error('VITE_SHAREPOINT_SHARE_URL is not configured.');
  }
  const token = await getAccessToken();

  const results = await Promise.allSettled(configured.map((l) => fetchWorkbookRows(token, l.shareUrl)));

  const rows: VehicleRow[] = [];
  const locationErrors: Record<string, string> = {};
  results.forEach((result, i) => {
    const name = configured[i].name;
    if (result.status === 'fulfilled') {
      const tagged = result.value.rows.map((r) => ({ ...r, location: name }));
      lastGood.set(name, tagged);
      rows.push(...tagged);
    } else {
      locationErrors[name] = errorMessage(result.reason);
      rows.push(...(lastGood.get(name) ?? []));
    }
  });

  // Every location failed and nothing cached → surface as a real error (retry UI).
  if (rows.length === 0 && Object.keys(locationErrors).length === configured.length) {
    throw new Error(Object.entries(locationErrors).map(([n, m]) => `${n}: ${m}`).join(' | '));
  }

  return {
    generatedAt: new Date().toISOString(),
    rows,
    locationErrors: Object.keys(locationErrors).length ? locationErrors : undefined,
  };
}
