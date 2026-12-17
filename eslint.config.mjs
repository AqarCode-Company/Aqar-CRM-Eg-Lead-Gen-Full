import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

/**
 * ESLint flat config.
 *
 * - Firebase security rules are linted via the official plugin.
 * - TypeScript type safety is enforced by `bun run typecheck` (tsc --noEmit),
 *   which is a separate CI gate from this lint step (issue #14).
 * - Broader TS/React/Hooks/a11y rules can be added here once typescript-eslint
 *   is introduced without breaking the frozen lockfile.
 */
export default [
  {
    ignores: [
      'dist/**/*',
      'node_modules/**/*',
      '**/*.min.js',
      'public/assets/**/*',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
