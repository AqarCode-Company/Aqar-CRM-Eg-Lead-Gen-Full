import { configureApiClient } from '@aqar/api-client';
import { auth } from '../firebase/config';
import { markDataLayerRejection } from '../lib/dataLayerRejection';

/**
 * The Vite app's binding of the shared data client.
 *
 * `@aqar/api-client` owns the transport and the Firestore-shaped API; it cannot read this app's
 * Firebase session or its rejection marker, so they are supplied here once. Every service keeps
 * importing this path, and therefore the same API as before the move.
 */
configureApiClient({
  getToken: async () => {
    const user = auth.currentUser;
    if (!user) throw new Error('Not signed in');
    return user.getIdToken();
  },
  markRejection: markDataLayerRejection,
});

export * from '@aqar/api-client';
