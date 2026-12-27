// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  authState: {
    authReady: true,
    user: { uid: 'workspace-a', email: 'owner@example.com', displayName: 'Owner' },
    signOut: vi.fn(),
  },
  configureApiClient: vi.fn(),
  doc: vi.fn((db: unknown, ...path: string[]) => ({ db, path })),
  getDoc: vi.fn(),
  serverTimestamp: vi.fn(() => '__SERVER_TIMESTAMP__'),
  setDoc: vi.fn(),
  createAuthRuntime: vi.fn(() => ({ auth: {}, googleProvider: {}, isConfigured: true })),
  markDataLayerRejection: vi.fn((error: unknown) => error),
  refresh: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@aqar/auth', () => ({
  AuthProvider: ({ children }: { children: import('react').ReactNode }) => children,
  createAuthRuntime: mocks.createAuthRuntime,
  useAuth: () => mocks.authState,
}));
vi.mock('@aqar/api-client', () => ({
  configureApiClient: mocks.configureApiClient,
  doc: mocks.doc,
  getDoc: mocks.getDoc,
  markDataLayerRejection: mocks.markDataLayerRejection,
  serverTimestamp: mocks.serverTimestamp,
  setDoc: mocks.setDoc,
}));
import { I18nProvider, useI18n } from '@aqar/i18n';
import { useTenant } from '@aqar/tenant-context';
import { AppProviders, loadAuthenticatedWorkspace, WorkspaceBootstrap } from './providers';

function Probe() {
  const { locale } = useI18n();
  const workspace = useTenant();
  return <p>{workspace.id}:{locale}</p>;
}

describe('Venture Studio authenticated workspace runtime', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    mocks.authState.authReady = true;
    mocks.authState.user = { uid: 'workspace-a', email: 'owner@example.com', displayName: 'Owner' };
    mocks.getDoc.mockReset();
    mocks.setDoc.mockReset();
    mocks.configureApiClient.mockReset();
    mocks.createAuthRuntime.mockReset().mockReturnValue({
      auth: {},
      googleProvider: {},
      isConfigured: true,
    });
    mocks.serverTimestamp.mockClear();
    mocks.doc.mockClear();
    mocks.getDoc.mockResolvedValue({
      data: () => ({
        ownerEmail: 'owner@example.com',
        ownerName: 'Owner',
        locale: 'en',
        timezone: 'Africa/Cairo',
        pageSize: 25,
        seededVersion: 3,
      }),
    });
  });

  it('loads tenant presentation data through the token-backed API and follows its locale', async () => {
    render(
      <I18nProvider initialLocale="ar">
        <WorkspaceBootstrap followWorkspaceLocale>
          <Probe />
        </WorkspaceBootstrap>
      </I18nProvider>,
    );

    expect(await screen.findByText('workspace-a:en')).toBeTruthy();
    expect(mocks.doc).toHaveBeenCalledWith({ kind: 'postgres-api' }, 'workspaces', 'workspace-a');
  });

  it('keeps the language the reader already chose over the workspace one', async () => {
    render(
      <I18nProvider initialLocale="ar">
        <WorkspaceBootstrap followWorkspaceLocale={false}>
          <Probe />
        </WorkspaceBootstrap>
      </I18nProvider>,
    );

    expect(await screen.findByText('workspace-a:ar')).toBeTruthy();
  });

  it('creates a missing workspace through the authenticated API before loading it', async () => {
    mocks.getDoc
      .mockResolvedValueOnce({ data: () => undefined })
      .mockResolvedValueOnce({
        data: () => ({
          ownerEmail: 'new-owner@example.com',
          ownerName: 'New Owner',
          locale: 'ar',
          timezone: 'Africa/Cairo',
          pageSize: 50,
          seededVersion: 0,
        }),
      });

    const workspace = await loadAuthenticatedWorkspace({
      uid: 'new-user',
      email: 'new-owner@example.com',
      displayName: 'New Owner',
    } as never);

    expect(mocks.setDoc).toHaveBeenCalledWith(
      { db: { kind: 'postgres-api' }, path: ['workspaces', 'new-user'] },
      expect.objectContaining({
        ownerId: 'new-user',
        ownerEmail: 'new-owner@example.com',
        ownerName: 'New Owner',
        locale: 'ar',
        timezone: 'Africa/Cairo',
        pageSize: 50,
        seededVersion: 0,
      }),
    );
    expect(mocks.getDoc).toHaveBeenCalledTimes(2);
    expect(workspace.id).toBe('new-user');
  });


  it('wires the complete Firebase config and token provider in the app runtime', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'https://api.example.test/api/db');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_API_KEY', 'test-api-key');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN', 'test.firebaseapp.com');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID', 'test-project');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET', 'test.appspot.com');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID', '123456');
    vi.stubEnv('NEXT_PUBLIC_FIREBASE_APP_ID', '1:123456:web:test');

    const getIdToken = vi.fn().mockResolvedValue('verified-id-token');
    mocks.createAuthRuntime.mockReturnValue({
      auth: { currentUser: { getIdToken } },
      googleProvider: {},
      isConfigured: true,
    } as never);

    render(
      <AppProviders initialLocale="ar" localeRecorded>
        <p>runtime-ready</p>
      </AppProviders>,
    );

    expect(await screen.findByText('runtime-ready')).toBeTruthy();
    await waitFor(() => expect(mocks.configureApiClient).toHaveBeenCalledTimes(1));
    expect(mocks.createAuthRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        config: {
          apiKey: 'test-api-key',
          authDomain: 'test.firebaseapp.com',
          projectId: 'test-project',
          storageBucket: 'test.appspot.com',
          messagingSenderId: '123456',
          appId: '1:123456:web:test',
        },
      }),
    );
    const runtime = mocks.configureApiClient.mock.calls[0]?.[0] as {
      baseUrl: string;
      getToken: () => Promise<string>;
      markRejection: unknown;
    };
    expect(runtime.baseUrl).toBe('https://api.example.test/api/db');
    expect(runtime.markRejection).toBe(mocks.markDataLayerRejection);
    await expect(runtime.getToken()).resolves.toBe('verified-id-token');
    expect(getIdToken).toHaveBeenCalledTimes(1);
  });
});
