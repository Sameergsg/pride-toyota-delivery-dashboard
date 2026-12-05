/**
 * Browser-side Microsoft sign-in (MSAL.js, Authorization Code + PKCE —
 * the standard SPA flow). Once signed in, the dashboard calls Microsoft
 * Graph directly from the browser to read the workbook — no backend, no
 * webhook, no polling infrastructure. This is the primary real-time path;
 * see SETUP.md for the one Azure Portal step it needs (a redirect URI).
 *
 * Uses the REDIRECT flow (not popup) — popups turned out to be unreliable
 * across real-world browser/extension combinations (nested-popup errors,
 * stuck "interaction in progress" state). Redirect just navigates the tab
 * away to Microsoft and back; the app re-processes the response on load
 * via ensureMsalReady()'s handleRedirectPromise() call.
 *
 * Falls back to the passcode + bundled-data.json flow automatically if
 * VITE_AZURE_CLIENT_ID isn't configured at build time.
 */
import { PublicClientApplication, InteractionRequiredAuthError, type AccountInfo } from '@azure/msal-browser';

const CLIENT_ID = import.meta.env.VITE_AZURE_CLIENT_ID || '';
const TENANT_ID = import.meta.env.VITE_AZURE_TENANT_ID || '';

export const isMsalConfigured = Boolean(CLIENT_ID && TENANT_ID);

// Files.Read.All (not just Files.Read) so this works for any org member
// the file gets shared with — not only its owner. See SETUP.md.
const SCOPES = ['Files.Read.All'];

let msalInstance: PublicClientApplication | null = null;
let readyPromise: Promise<PublicClientApplication> | null = null;

/**
 * Initializes MSAL and processes any pending redirect response (the
 * result of a just-completed signIn() round trip). Call this once on app
 * mount before checking getActiveAccount() — cheap/safe to call more than
 * once, subsequent calls reuse the same promise.
 */
export function ensureMsalReady(): Promise<PublicClientApplication> {
  if (!isMsalConfigured) {
    return Promise.reject(new Error('MSAL is not configured (VITE_AZURE_CLIENT_ID/VITE_AZURE_TENANT_ID missing).'));
  }
  if (!readyPromise) {
    const app = new PublicClientApplication({
      auth: {
        clientId: CLIENT_ID,
        authority: `https://login.microsoftonline.com/${TENANT_ID}`,
        redirectUri: window.location.origin + import.meta.env.BASE_URL,
      },
      cache: {
        cacheLocation: 'localStorage', // survives tab/browser restarts
      },
    });
    msalInstance = app;
    readyPromise = app.initialize().then(async () => {
      const result = await app.handleRedirectPromise();
      if (result?.account) {
        app.setActiveAccount(result.account);
      }
      return app;
    });
  }
  return readyPromise;
}

export function getActiveAccount(): AccountInfo | null {
  if (!msalInstance) return null;
  return msalInstance.getActiveAccount() ?? msalInstance.getAllAccounts()[0] ?? null;
}

/**
 * Kicks off sign-in by navigating the current tab to Microsoft — this
 * call does not "return" in the success case (the page unloads). The app
 * resumes on the next load via ensureMsalReady() processing the redirect
 * response, and the caller's UI naturally re-renders as signed-in.
 */
export async function signIn(): Promise<void> {
  const app = await ensureMsalReady();
  await app.loginRedirect({ scopes: SCOPES });
}

export async function signOut(): Promise<void> {
  const app = await ensureMsalReady();
  const account = getActiveAccount();
  if (account) {
    await app.logoutRedirect({ account });
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Gets a Graph access token, silently refreshing if there's already a
 * signed-in account. If interactive sign-in is genuinely required (token
 * expired with no valid session — MSAL is certain, via
 * InteractionRequiredAuthError), redirects to sign in again.
 *
 * A plain `timed_out` (MSAL's silent renewal — sometimes iframe-based —
 * taking too long, e.g. a slow network response or a browser blocking
 * third-party storage access) does NOT mean re-auth is needed, so instead
 * of surfacing it immediately we retry silently a couple of times first;
 * it's usually transient. Only genuinely stuck timeouts propagate up to
 * the caller's error UI.
 */
export async function getAccessToken(): Promise<string> {
  const app = await ensureMsalReady();
  const account = getActiveAccount();
  if (!account) {
    throw new Error('Not signed in.');
  }

  const MAX_ATTEMPTS = 2;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const result = await app.acquireTokenSilent({ scopes: SCOPES, account });
      return result.accessToken;
    } catch (err) {
      if (err instanceof InteractionRequiredAuthError) {
        await app.acquireTokenRedirect({ scopes: SCOPES });
        // Navigates away — nothing after this line runs in this page load.
        throw new Error('Redirecting to sign in again…');
      }
      const code = (err as { errorCode?: string })?.errorCode;
      if (code === 'timed_out') {
        if (attempt < MAX_ATTEMPTS) {
          await sleep(attempt * 800);
          continue;
        }
        // Still timing out: silent renewal (a hidden iframe) is being blocked
        // — typically third-party-cookie / tracking protection, or an expired
        // 24h SPA refresh token. A full-page redirect doesn't use an iframe, so
        // it works there; if the user is still signed in at Microsoft it
        // bounces straight back without a prompt. Guarded so a persistently
        // failing redirect can't loop: at most one automatic redirect per 2 min.
        const KEY = 'ptd.msal.timeoutRedirectAt';
        const last = Number(sessionStorage.getItem(KEY) || 0);
        if (Date.now() - last > 120_000) {
          sessionStorage.setItem(KEY, String(Date.now()));
          await app.acquireTokenRedirect({ scopes: SCOPES, account });
          throw new Error('Redirecting to sign in again…');
        }
      }
      throw err;
    }
  }
  // Unreachable (loop always returns or throws), but keeps TS satisfied.
  throw new Error('Failed to acquire access token.');
}
