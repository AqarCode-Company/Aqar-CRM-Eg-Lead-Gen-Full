import { readdirSync, readFileSync, statSync } from 'node:fs';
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
/** The whole stylesheet: the entry and the three files it imports. */
function readStyles(): string {
  return ['index.css', 'styles/tokens.css', 'styles/base.css', 'styles/primitives.css']
    .map((file) => readFileSync(join(SRC, file), 'utf8'))
    .join('\n');
}
const UI_DIR = join(SRC, 'components', 'ui');

function walk(dir: string, out: string[] = []): string[] {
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

    for (const file of walk(SRC)) {
      if (file.startsWith(UI_DIR)) continue;
      const rel = relative(SRC, file);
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
    for (const file of walk(SRC)) {
      const rel = relative(SRC, file);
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
    for (const file of walk(SRC)) {
      const rel = relative(SRC, file);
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
    for (const file of walk(SRC)) {
      if (file.endsWith('index.css')) continue;
      const rel = relative(SRC, file);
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
    for (const file of walk(SRC)) {
      const rel = relative(SRC, file);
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
    const trap = readFileSync(join(UI_DIR, 'useFocusTrap.ts'), 'utf8');
    expect(trap).toMatch(/event\.key !== 'Tab'/);
    // The restore target has to survive a second mount of the trap (see focusRestore.ts) and a
    // detached opener has to fall back rather than drop focus on the body.
    expect(trap).toMatch(/captureRestoreTarget/);
    expect(trap).toMatch(/isConnected/);
    expect(trap).toMatch(/data-focus-return/);
    const primitives = readFileSync(join(UI_DIR, 'Primitives.tsx'), 'utf8');
    expect(primitives).toMatch(/aria-modal="true"/);
    // The opener is captured during render; capturing in the effect sees the panel's first field
    // and the close restore then lands on a detached node.
    expect(primitives).toMatch(/wasOpen\.current/);
    expect(primitives).toMatch(/useFocusTrap<HTMLDivElement>\(open, openerRef\)/);
  });

  it('keeps table headers and images accessible', () => {
    // A column header without scope makes a screen reader read the cell without saying
    // which column it belongs to; an image without alt is announced by its file name.
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const rel = relative(SRC, file);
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
    const source = readFileSync(join(UI_DIR, 'Primitives.tsx'), 'utf8');
    expect(source).toMatch(/resize-y/);
    expect(source).toMatch(/max-h-\[var\(--textarea-max-block\)\]/);
  });

  it('has no raw form element outside the primitives', () => {
    // A raw <form> keeps the browser's own validation bubble, which draws in the
    // browser's language, ignores our RTL layout and our tokens. Every form goes
    // through components/ui/Form, which sets noValidate and reports what is missing.
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      if (file.startsWith(UI_DIR)) continue;
      const rel = relative(SRC, file);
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
    const allowed = new Set(['components/ui/Primitives.tsx']);
    const offenders: string[] = [];

    for (const file of walk(SRC)) {
      const rel = relative(SRC, file);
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
    const source = readFileSync(join(process.cwd(), 'src', 'components', 'layout', 'AppShell.tsx'), 'utf8');
    const skip = source.indexOf("href=\"#crm-main\"");
    const aside = source.indexOf('<aside');
    expect(skip).toBeGreaterThan(-1);
    expect(aside).toBeGreaterThan(-1);
    expect(skip).toBeLessThan(aside);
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
    const allowed = new Set(['components/ui/Controls.tsx']);
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const rel = relative(SRC, file);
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
 * The footer sits on the bottom edge of the body, whatever the content length.
 *
 * The shell is a column one viewport tall (dvh, so mobile browser chrome cannot leave a strip of
 * nothing), the main area takes the free space, and the content column is at least as tall as the
 * space it scrolls in with the footer pushed down by mt-auto. Without the last two the footer floats
 * under the skeleton rows in the middle of the screen whenever a page is shorter than the viewport.
 */
describe('the shell keeps the footer at the bottom of the body', () => {
  const shell = readFileSync(join(SRC, 'components', 'layout', 'AppShell.tsx'), 'utf8');

  it('sizes the shell to the dynamic viewport height', () => {
    expect(shell).toMatch(/className="flex h-dvh w-full overflow-hidden/);
  });

  it('gives the main area the free space', () => {
    expect(shell).toMatch(/<main[^>]*className="[^"]*\bflex-1\b/);
  });

  it('stretches the content column and pushes the footer to its bottom', () => {
    const classLists = Array.from(shell.matchAll(/\bclassName="([^"]+)"/g), ([, value]) => value.split(/\s+/));
    expect(classLists.some((classes) => classes.includes('crm-scroll-content'))).toBe(true);
    expect(classLists.some((classes) => ['flex', 'min-h-full', 'flex-col'].every((token) => classes.includes(token)))).toBe(true);
    expect(shell).toMatch(/<footer className="mt-auto /);
  });

  it('has no viewport unit other than dvh for a page-height column', () => {
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\bmin-h-screen\b/g)) {
        offenders.push(`${relative(SRC, file)}:${source.slice(0, match.index).split('\n').length}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('choice controls come from the set', () => {
  it('keeps the checkbox, radio, switch and date field in one primitive file', () => {
    const source = readFileSync(join(UI_DIR, 'Choice.tsx'), 'utf8');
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
    for (const file of walk(SRC)) {
      if (file.startsWith(UI_DIR)) continue;
      const rel = relative(SRC, file);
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
    const allowed = new Set(['features/social/socialErrors.ts']);
    const offenders: string[] = [];
    // Screens only: a service or a worker may carry a message upward, and the screen that shows it goes
    // through formatAppError. What must not happen is a screen putting an exception on the glass.
    for (const file of walk(join(SRC, 'features')).concat([join(SRC, 'App.tsx')])) {
      const rel = relative(SRC, file);
      if (allowed.has(rel)) continue;
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/instanceof Error \? [A-Za-z]+\.message/g)) {
        offenders.push(`${rel}:${source.slice(0, match.index).split('\n').length}`);
      }
    }
    expect(offenders).toEqual([]);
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
