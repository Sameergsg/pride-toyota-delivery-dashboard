/**
 * Dealership locations, each backed by its own SharePoint workbook (same
 * column layout). To add another location, add one entry here plus the
 * matching VITE_* env var (deploy.yml / vite-env.d.ts). The share links
 * are public identifiers like the client/tenant IDs — access is enforced
 * by Microsoft Graph with each signed-in user's own permissions.
 */
export interface LocationConfig {
  /** Display name, also stored on every row as `row.location`. */
  name: string;
  shareUrl: string;
}

export const LOCATIONS: LocationConfig[] = [
  { name: 'Bhiwani', shareUrl: import.meta.env.VITE_SHAREPOINT_SHARE_URL || '' },
  { name: 'Noida', shareUrl: import.meta.env.VITE_SHAREPOINT_SHARE_URL_NOIDA || '' },
];

/** Shown when a row carries no location (legacy single-file data.json — Bhiwani only). */
export const DEFAULT_LOCATION = LOCATIONS[0].name;

/** Selected on first load. Both can be toggled on together to see combined stock. */
export const DEFAULT_SELECTED_LOCATIONS = [DEFAULT_LOCATION];
