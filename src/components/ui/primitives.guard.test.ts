import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A guard so the platform defaults cannot come back.
 *
 * Every form control has to be a primitive in components/ui, because that is where the
 * tokens, the focus ring, the disabled state and the platform-default overrides live. A
 * raw input or select anywhere else silently renders the browser's own control instead,
 * which is exactly how the native spinner arrows and the OS dropdown got in.
 */
const SRC = join(process.cwd(), 'src');

/**
 * Offender paths are reported as repository paths, with forward slashes on every OS, so the
 * allow-lists below mean the same thing on Windows as on Linux CI, and a path is readable
 * whether the file lives under `src/`, under `packages/` or under `apps/`.
 */
function relPath(file: string): string {
  return relative(process.cwd(), file).split('\\').join('/');
}
/** The whole stylesheet: the entry and the three files it imports. */
function readStyles(): string {
  return [
    'index.css',
    '../packages/design-tokens/tokens.css',
    '../packages/ui/src/styles/base.css',
    '../packages/ui/src/styles/primitives.css',
  ]
    .map((file) => readFileSync(join(SRC, file), 'utf8'))
    .join('\n');
}
const UI_DIR = join(SRC, 'components', 'ui');
/** The shared UI package: the implementation behind the transitional re-exports. */
const SHARED_UI_DIR = join(process.cwd(), 'packages', 'ui', 'src');
/**
 * Where the screens that render a control actually live.
 *
 * The guard was written when every screen sat under `src/`, and it read `src/` and the shared
 * UI package only. The journeys have since moved into the seven apps under `apps/<app>/app`
 * and `apps/<app>/features`, so a guard that still read `src/` alone would pass while covering
 * none of the screens it exists to protect: the rules would match an ever smaller set of files
 * and the gate would stay green.
 *
 * The app roots are read from disk rather than listed, so an eighth app is covered the day it
 * lands. A scope that matches no file fails the "every guard scope matches files" suite below
 * instead of passing quietly over an empty set.
 */
const APPS_DIR = join(process.cwd(), 'apps');
const APP_SUBDIRS = ['app', 'features'];

/** One entry per app directory on disk, in a stable order. */
function appNames(): string[] {
  if (!existsSync(APPS_DIR)) return [];
  return readdirSync(APPS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** Every source root the guard reads, each named so a zero-match can say which one is empty. */
const SCOPES: Record<string, string[]> = {
  'the legacy app under src/': [SRC],
  'the shared UI package': [SHARED_UI_DIR],
  'the extracted apps under apps/': appNames().flatMap((app) =>
    APP_SUBDIRS.map((sub) => join(APPS_DIR, app, sub)),
  ),
};
const SOURCE_ROOTS = Object.values(SCOPES).flat();
const sourceFiles = () => SOURCE_ROOTS.flatMap((root) => walk(root));
/** A primitive file, wherever the design system lives. */
const isUi = (file: string) => file.startsWith(UI_DIR) || file.startsWith(SHARED_UI_DIR);

function walk(dir: string, out: string[] = []): string[] {
  // A root that does not exist is an empty set, not a crash: the zero-match suite reports it
  // as the regression it is, naming the scope.
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
  }
  return out;
}

const RAW_CONTROL = /<(input|select|textarea)\b/g;

describe('form controls come from components/ui', () => {
  it('has no raw input, select or textarea outside the primitives', () => {
    const offenders: string[] = [];

    for (const file of sourceFiles()) {
      if (isUi(file)) continue;
      const rel = relPath(file);
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(RAW_CONTROL)) {
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} <${match[1]}>`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('never hands a field to the platform picker', () => {
    // These input types open UI the browser draws: its own calendar, its own clock, its own colour
    // wheel, none of it reachable from CSS and each looking like a different product. A date is the
    // shared DatePicker, a time is the shared TimeField. The rule applies inside components/ui too,
    // because that is where a raw control would be hidden.
    const NATIVE_PICKER = /type=(?:"|')(date|time|datetime-local|month|week|color)(?:"|')/g;
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      const rel = relPath(file);
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(NATIVE_PICKER)) {
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} type="${match[1]}"`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('never prints a URL as the label', () => {
    // A stored URL is a value, not a label. Printed, it puts a scheme, a path and percent-encoded
    // Arabic in front of the reader. The name is the link text and the bare domain sits beside it
    // (components/ui/WebsiteLink); a raw URL is only ever inside the field that edits it.
    const URL_AS_TEXT = />\s*\{[A-Za-z0-9_.]+\.(website|url|permalink|demoUrl|mediaUrl|link)\}\s*</g;
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      const rel = relPath(file);
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(URL_AS_TEXT)) {
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} ${match[0].trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('styles every scrollbar from one place, and hides the platform buttons', () => {
    // He has asked for this repeatedly: the arrows Chromium draws at the ends of a scrollbar. They are
    // killed in index.css and nowhere else, and the bar is themed for all three engines there too, so
    // a component that styles its own bar is a divergence and fails here.
    const css = readStyles();
    expect(css).toMatch(/::-webkit-scrollbar-button\s*\{[^}]*display:\s*none/);
    expect(css).toMatch(/::-webkit-scrollbar-corner/);
    // The standard properties must stay inside the @supports guard: outside it, Chromium drops the
    // webkit bar and draws the platform one with its arrow buttons.
    expect(css).toMatch(/@supports not selector\(::-webkit-scrollbar\)/);
    expect(css).toMatch(/scrollbar-width:\s*thin/);
    expect(css).toMatch(/scrollbar-color:/);
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      // The one place is the stylesheet entry: the legacy app's index.css and the shared
      // packages/ui base.css the Next apps import. A component that styles its own bar still fails.
      if (file.endsWith('index.css') || file.endsWith(join('styles', 'base.css'))) continue;
      const rel = relPath(file);
      const source = readFileSync(file, 'utf8');
      if (/::-webkit-scrollbar/.test(source)) offenders.push(`${rel} styles its own scrollbar`);
    }
    expect(offenders).toEqual([]);
  });

  it('gives every button a visible keyboard focus', () => {
    // Raw buttons in the views carry their own class strings and most of them never declared
    // a focus ring, so a keyboard user tabbed through them blind. The stylesheet covers any
    // button that does not set its own `focus-visible:` treatment.
    const css = readStyles();
    expect(css).toMatch(/button:focus-visible:not\(\[class\*='focus-visible:'\]\)/);
  });

  it('keeps layout direction logical, never physical', () => {
    // The Arabic UI mirrors through logical properties. A physical margin or an absolutely
    // placed `left`/`right` stays put when the document flips and the layout mirrors wrong.
    const PHYSICAL = /\b(?:ml|mr|pl|pr)-(?=[0-9])|\btext-(?:left|right)\b|\b(?:left|right)-(?=[0-9])/g;
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      const rel = relPath(file);
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(PHYSICAL)) {
        // `left`/`right` are legitimate as object keys and in transform strings; only a
        // Tailwind class inside a className string matters here.
        const line = source.slice(0, match.index).split('\n').length;
        const context = source.split('\n')[line - 1];
        if (!/class|className|cn\(/.test(context)) continue;
        offenders.push(`${rel}:${line} ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps the dialog focus trap and its focus restore', () => {
    // A dialog that does not trap Tab lets the keyboard walk into the page behind the
    // overlay, and one that does not restore focus drops the user at the top of the document.
    const trap = readFileSync(join(SHARED_UI_DIR, 'useFocusTrap.ts'), 'utf8');
    expect(trap).toMatch(/event\.key !== 'Tab'/);
    // The restore target has to survive a second mount of the trap (see focusRestore.ts) and a
    // detached opener has to fall back rather than drop focus on the body.
    expect(trap).toMatch(/captureRestoreTarget/);
    expect(trap).toMatch(/isConnected/);
    expect(trap).toMatch(/data-focus-return/);
    const primitives = readFileSync(join(SHARED_UI_DIR, 'Primitives.tsx'), 'utf8');
    expect(primitives).toMatch(/aria-modal="true"/);
    // The opener is captured during render; capturing in the effect sees the panel's first field
    // and the close restore then lands on a detached node.
    expect(primitives).toMatch(/wasOpen\.current/);
    // The trap remains active while AnimatePresence completes the exit, then restores focus.
    expect(primitives).toMatch(/useFocusTrap<HTMLDivElement>\(modalActive, openerRef\)/);
    expect(primitives).toMatch(/onExitComplete=\{\(\) => setIsExiting\(false\)\}/);
    expect(primitives).toMatch(/if \(!modalActive\) return;/);
  });

  it('animates shared dropdown and select menus without changing their semantics', () => {
    const primitives = readFileSync(join(SHARED_UI_DIR, 'Primitives.tsx'), 'utf8');
    // Both portals retain their native ARIA roles and keyboard handlers while AnimatePresence
    // handles exit; animation is gated until the user's reduced-motion preference is known.
    expect(primitives).toMatch(/role="menu"[\s\S]*?onExitComplete/);
    expect(primitives).toMatch(/role="listbox"[\s\S]*?onKeyDown=\{handleKeyDown\}[\s\S]*?AnimatePresence/);
    expect(primitives.match(/const canAnimate = reduceMotion === false;/g)).toHaveLength(2);
    expect(primitives.match(/exit=\{\{ opacity: 0, y: canAnimate \? -3 : 0/g)).toHaveLength(2);
  });

  it('keeps table headers and images accessible', () => {
    // A column header without scope makes a screen reader read the cell without saying
    // which column it belongs to; an image without alt is announced by its file name.
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      const rel = relPath(file);
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/<th\b[^>]*>/g)) {
        if (!/\bscope=/.test(match[0])) {
          offenders.push(`${rel}:${source.slice(0, match.index).split('\n').length} <th> without scope`);
        }
      }
      for (const match of source.matchAll(/<img\b[^>]*>/g)) {
        if (!/\balt=/.test(match[0])) {
          offenders.push(`${rel}:${source.slice(0, match.index).split('\n').length} <img> without alt`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps the textarea resize under our control', () => {
    // The platform draws its own diagonal grip and lets a textarea be dragged wider than
    // its column. The primitive allows vertical resize only, and caps it.
    const source = readFileSync(join(SHARED_UI_DIR, 'Primitives.tsx'), 'utf8');
    expect(source).toMatch(/resize-y/);
    expect(source).toMatch(/max-h-\[var\(--textarea-max-block\)\]/);
  });

  it('has no raw form element outside the primitives', () => {
    // A raw <form> keeps the browser's own validation bubble, which draws in the
    // browser's language, ignores our RTL layout and our tokens. Every form goes
    // through components/ui/Form, which sets noValidate and reports what is missing.
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      if (isUi(file)) continue;
      const rel = relPath(file);
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/<form\b/g)) {
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} <form>`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('never renders a native spinner or native picker by accident', () => {
    // type=number is allowed only inside Input, which hides the spinners and the wheel.
    const allowed = new Set(['src/components/ui/Primitives.tsx']);
    const offenders: string[] = [];

    for (const file of sourceFiles()) {
      const rel = relPath(file);
      if (allowed.has(rel)) continue;
      const source = readFileSync(file, 'utf8');
      // A raw <input> with one of these types is the platform control; the same type on
      // the Input primitive is ours and allowed.
      for (const match of source.matchAll(/<input\b[^>]*?\btype="(number|date|time|datetime-local|month|week)"/g)) {
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} raw <input type=${match[1]}>`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('keeps the skip link ahead of the sidebar in DOM order', () => {
    // The sidebar is a focusable nav; if it comes first in the document, the first Tab never
    // reaches the skip link and keyboard users have to walk the whole menu to get to content.
    // Both live in the shell frame now, so the order is checked there, once, for every page.
    const source = readFileSync(join(process.cwd(), 'packages', 'ui', 'src', 'shell', 'ShellFrame.tsx'), 'utf8');
    const skip = source.indexOf('crm-skip-link');
    const sidebar = source.indexOf('{sidebar}');
    expect(skip).toBeGreaterThan(-1);
    expect(sidebar).toBeGreaterThan(-1);
    expect(skip).toBeLessThan(sidebar);
  });

  it('keeps an Arabic family in the monospace stack', () => {
    // Plex Mono has no Arabic glyphs. Without a shaping Arabic family in the stack, any
    // Arabic string that lands in a mono slot (a palette hint, an error message) renders with
    // broken joins and clipped descenders. The stack is the --font-code token now, so the
    // check follows the token instead of reading the name out of the rule.
    const css = readStyles();
    const token = /--font-code:\s*([^;]+);/.exec(css);
    expect(token).not.toBeNull();
    expect(token?.[1]).toContain('IBM Plex Sans Arabic');
    const block = css.slice(css.indexOf('.font-mono-tech'));
    const rule = block.slice(0, block.indexOf('}'));
    expect(rule).toContain('var(--font-code)');
  });

  it('renders every table through the table primitive', () => {
    // A hand-written table wrapper scrolls with the page, so the header and the horizontal
    // scrollbar leave the screen. The primitive owns the scroll box and the sticky header.
    const allowed = new Set(['packages/ui/src/Controls.tsx']);
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      const rel = relPath(file);
      if (allowed.has(rel)) continue;
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/<table\b/g)) {
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} raw <table>`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

/**
 * The shell: one frame, three rows, and the footer is a row of its own.
 *
 * The footer used to be the last child of the scroller, pushed down with mt-auto. On a short page
 * it floated in the middle of the screen, on a long one it sat under the last row of content
 * instead of on the bottom edge, and on a phone it took a strip of the window the keyboard was
 * about to cover. It is a row of the shell grid now: header, the one scrolling region, footer. Only
 * the middle row scrolls. These tests pin that shape, because it is the whole point of the change
 * and the easiest thing to undo by accident.
 */
describe('the shell pins the footer outside the scroll region', () => {
  const frame = readFileSync(join(SHARED_UI_DIR, 'shell', 'ShellFrame.tsx'), 'utf8');
  const styles = readStyles();

  it('renders the footer after the scrolling region, never inside it', () => {
    const mainOpen = frame.indexOf('crm-shell-scroll');
    const mainClose = frame.indexOf('</main>');
    const footer = frame.indexOf('crm-shell-footer');
    expect(mainOpen).toBeGreaterThan(-1);
    expect(mainClose).toBeGreaterThan(mainOpen);
    expect(footer).toBeGreaterThan(mainClose);
    // The scroller holds the route and nothing else.
    expect(frame.slice(mainOpen, mainClose)).not.toContain('crm-shell-footer');
  });

  it('leaves no footer markup to a screen', () => {
    // One footer, in the frame. A screen that writes its own is a second bottom edge.
    // Two exceptions, and they are not the app chrome: the proposal sheet prints its own footer
    // onto the paper, and the login screen renders before a shell exists at all.
    const allowed = new Set(['ShellFrame.tsx', 'ProposalSheet.tsx', 'LoginScreen.tsx']);
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      const rel = relPath(file);
      if (allowed.has(rel.split('/').pop() ?? '')) continue;
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/<footer\b/g)) {
        offenders.push(`${rel}:${source.slice(0, match.index).split('\n').length}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('sizes the shell to the viewport and gives the scrolling row the free space', () => {
    expect(styles).toMatch(/\.crm-shell\s*\{[^}]*block-size:\s*var\(--shell-block\)/);
    expect(styles).toMatch(/\.crm-shell-content\s*\{[^}]*grid-template-rows:\s*auto minmax\(0, 1fr\) auto/);
    expect(styles).toMatch(/\.crm-shell-scroll\s*\{[^}]*overflow-y:\s*auto/);
  });

  it('hides the footer while a field has focus, and brings it back', () => {
    // A fixed footer on a phone competes with the keyboard. The rule is in the layer, so a new
    // page inherits it and no page writes it.
    expect(styles).toMatch(/\.crm-shell:has\([^}]*?:focus\)\s*\.crm-shell-footer\s*\{\s*display:\s*none/);
  });

  it('has no viewport unit other than dvh for a page-height column', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\bmin-h-screen\b/g)) {
        offenders.push(`${relPath(file)}:${source.slice(0, match.index).split('\n').length}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('the public pages sit in the same shell, without a session', () => {
  it('builds the legal pages on the public layout, not on auth', () => {
    const legal = readFileSync(join(SHARED_UI_DIR, 'legal', 'LegalShell.tsx'), 'utf8');
    const publicShell = readFileSync(join(SHARED_UI_DIR, 'legal', 'PublicShell.tsx'), 'utf8');
    expect(legal).toContain('PublicShell');
    const code = (source: string) =>
      source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const source of [legal, publicShell]) {
      expect(code(source)).not.toMatch(/useAuth|AuthProvider|LoginScreen/);
    }
  });

  it('renders them before the auth provider, so a signed-out visitor never sees a login', () => {
    // A Meta reviewer opens /privacy-policy with no account. If the public pages rendered inside
    // AuthProvider, a login screen would stand between them and the page.
    const app = readFileSync(join(SRC, 'App.tsx'), 'utf8');
    const publicRoute = app.indexOf('PUBLIC_PAGES[path]');
    const provider = app.indexOf('<AuthProvider>');
    expect(publicRoute).toBeGreaterThan(-1);
    expect(provider).toBeGreaterThan(publicRoute);
  });
});

describe('choice controls come from the set', () => {
  it('keeps the checkbox, radio, switch and date field in one primitive file', () => {
    const source = readFileSync(join(SHARED_UI_DIR, 'Choice.tsx'), 'utf8');
    for (const name of ['Checkbox', 'Radio', 'RadioGroup', 'Switch', 'DateField']) {
      expect(source).toMatch(new RegExp(`export (const|function) ${name}\\b`));
    }
    // The native date input opens the platform grid; a date is built from our own selects.
    expect(source).not.toMatch(/type="date"/);
  });

  it('has no hand-rolled checkbox, radio or switch outside the primitives', () => {
    // A div with role=checkbox, a styled span with role=switch: they look like ours and behave like
    // nothing. The keyboard, the screen reader and the RTL toggle all live in the primitive.
    const offenders: string[] = [];
    for (const file of sourceFiles()) {
      if (isUi(file)) continue;
      const rel = relPath(file);
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/role="(checkbox|radio|switch)"/g)) {
        offenders.push(`${rel}:${source.slice(0, match.index).split('\n').length} role="${match[1]}"`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('a failure reaches the screen in the owner language', () => {
  it('never prints a raw exception message from a screen', () => {
    // err.message can be a JSON payload from the service, a database column name or an English provider
    // string. Every screen goes through formatAppError, which says it in the owner's language.
    // formatAppError is the one place that reads a message; socialErrors reads one only to check it is
    // already Arabic before showing it, which is the same rule from the other side.
    const allowed = new Set(['src/features/social/socialErrors.ts']);
    const offenders: string[] = [];
    // Screens only: a service or a worker may carry a message upward, and the screen that shows it goes
    // through formatAppError. What must not happen is a screen putting an exception on the glass.
    // The extracted apps are screens too: their routes live in `app/` and their views in `features/`.
    const screens = walk(join(SRC, 'features')).concat([join(SRC, 'App.tsx')]);
    for (const app of appNames()) {
      for (const sub of APP_SUBDIRS) {
        screens.push(...walk(join(APPS_DIR, app, sub)).filter((file) => file.endsWith('.tsx')));
      }
    }
    for (const file of screens) {
      const rel = relPath(file);
      if (allowed.has(rel)) continue;
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/instanceof Error \? [A-Za-z]+\.message/g)) {
        offenders.push(`${rel}:${source.slice(0, match.index).split('\n').length}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('motion preference safety', () => {
  it('does not enable decorative movement before the user preference resolves', () => {
    const motion = readFileSync(join(SHARED_UI_DIR, 'motion.ts'), 'utf8');
    const app = readFileSync(join(SRC, 'App.tsx'), 'utf8');
    // useReducedMotion can be null during initial render/hydration. Only an explicit
    // false means the browser has resolved that the user allows full motion.
    expect(motion).toMatch(/const reduce = prefersReduced !== false;/);
    expect(motion).toMatch(/hoverEnabled: canHover && !reduce/);
    expect(motion).toMatch(/route: 0\.2/);
    expect(motion).toMatch(/entrance: 0\.32/);
    expect(motion).toMatch(/data: 0\.5/);
    expect(motion).toMatch(/surface: 0\.26/);
    const styles = readStyles();
    expect(styles).toMatch(/--duration-surface: 260ms/);
    expect(styles).toMatch(/transform var\(--duration-surface\) var\(--ease-out\)/);
    expect(motion).toMatch(/duration: 0\.28, bounce: 0\.08/);
    expect(app).toMatch(/const canAnimateRoutes = useReducedMotion\(\) === false;/);
    expect(app).toMatch(/transition=\{\{ duration: canAnimateRoutes \? DURATION\.route : 0/);

    const primitives = readFileSync(join(SHARED_UI_DIR, 'Primitives.tsx'), 'utf8');
    expect(primitives).toMatch(/const canAnimate = reduce === false;/);
    expect(primitives).toMatch(/duration: canAnimate \? DURATION\.ui : 0/);

    const toasts = readFileSync(join(SHARED_UI_DIR, 'ToastContext.tsx'), 'utf8');
    expect(toasts).toMatch(/const canAnimate = reduceMotion === false;/);
    expect(toasts).toMatch(/duration: canAnimate \? 0\.18 : 0/);

    const assistant = readFileSync(join(SRC, 'features', 'assistant', 'AssistantWidget.tsx'), 'utf8');
    expect(assistant).toMatch(/const canAnimateTurns = useReducedMotion\(\) === false;/);
    expect(assistant).toMatch(/<AnimatePresence initial=\{false\}>[\s\S]*?turns\.map/);
    expect(assistant).toMatch(/duration: canAnimateTurns \? DURATION\.ui : 0/);
  });
});

describe('the three boundary levels exist', () => {
  const app = readFileSync(join(SRC, 'App.tsx'), 'utf8');

  it('keeps every route inside a view boundary', () => {
    // Without this a view that throws took the whole app down; the sidebar and header went with it.
    expect(app).toMatch(/<ViewBoundary where=\{`route:\$\{route\}`\}>/);
  });

  it('keeps the app inside the root boundary', () => {
    expect(app).toMatch(/<ErrorBoundary>/);
  });
});

/**
 * A guard that matches nothing is worse than no guard.
 *
 * The rules above read a set of roots. When the code moved into `apps/`, every rule that read
 * `src/` kept passing over the files that were left there and stopped covering the screens that
 * had moved, and nothing failed: the gate was green and protecting a shrinking set. So the
 * scopes are held to files, and the app scan is held to every app on disk. A path that moves
 * again breaks this suite by name instead of quietly emptying a rule.
 */
describe('every guard scope matches files', () => {
  for (const [label, roots] of Object.entries(SCOPES)) {
    it(`matches source files in ${label}`, () => {
      const files = roots.flatMap((root) => walk(root));
      expect(
        files.length,
        `${label} matched no source file. Every rule that reads this scope would pass over an empty set; point it at where the code lives.`,
      ).toBeGreaterThan(0);
    });
  }

  it('matches source files in every app under apps/', () => {
    const apps = appNames();
    expect(apps.length, 'no app directory under apps/').toBeGreaterThan(0);
    for (const app of apps) {
      const files = APP_SUBDIRS.flatMap((sub) => walk(join(APPS_DIR, app, sub)));
      expect(files.length, `apps/${app} matched no source file under app/ or features/`).toBeGreaterThan(0);
    }
  });

  it('reads every app file, not only the ones under src/', () => {
    // The scan set is what every rule above shares. An app file missing from it is a rule that
    // cannot see the control it was written to catch.
    const scanned = new Set(sourceFiles());
    for (const app of appNames()) {
      for (const sub of APP_SUBDIRS) {
        for (const file of walk(join(APPS_DIR, app, sub))) {
          expect(scanned.has(file), `${relPath(file)} is outside the guard's scan set`).toBe(true);
        }
      }
    }
  });
});
