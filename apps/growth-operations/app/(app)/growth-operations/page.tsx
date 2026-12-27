import { HomeGate } from '../HomeGate';

/**
 * Growth & Operations' front page.
 *
 * The route is the gate: the screen itself lives in `features/home`, and it renders only for a
 * signed-in visitor. `/` is the workspace entrance in this application, not a public page.
 */
export default function HomePage() {
  return <HomeGate />;
}
