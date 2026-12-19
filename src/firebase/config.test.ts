import { describe, expect, it, vi } from 'vitest';

/**
 * The blank page this guards against: a missing web config used to throw while the module loaded, so
 * React never mounted and the reason stayed in the console. An empty config now has to load cleanly
 * and say what is missing, which is what the sign-in screen shows.
 */
describe('firebase config', () => {
  it('loads with an empty web config and names every missing value', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', '');
    vi.stubEnv('VITE_FIREBASE_APP_ID', '');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});

    const config = await import('./config');

    expect(config.isFirebaseConfigured).toBe(false);
    expect(config.missingFirebaseVars).toEqual([
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_APP_ID',
    ]);
    expect(config.firebaseConfigError).toContain('VITE_FIREBASE_API_KEY');
    // The handle the rest of the app imports is still there, so no other module has to guard.
    expect(config.auth).toBeTruthy();
    expect(config.db.kind).toBe('postgres-api');
    expect(errors).toHaveBeenCalled();

    errors.mockRestore();
  });
});
