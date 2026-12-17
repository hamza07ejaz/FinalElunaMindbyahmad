/**
 * What kind of address a link in a post points at.
 *
 * Posts are written by an admin, but a URL pasted into one is still untrusted
 * text — it may have come from a document, a client, or an AI draft — and a
 * scheme that executes on click has no business reaching an href. Keeping the
 * decision here rather than inline in the renderer means it can be tested
 * against the forms that are actually used to get past this kind of check.
 */

export type Link =
  | { kind: "internal" | "anchor"; href: string; newTab: false }
  | { kind: "external"; href: string; newTab: true }
  | { kind: "mail"; href: string; newTab: false }
  | { kind: "unsafe"; href: null; newTab: false };

/** Schemes that do something other than fetch a document. */
const EXECUTES = /^(javascript|data|vbscript|file|blob):/i;

/** Schemes that are safe and are not web pages. */
const MESSAGING = /^(mailto|tel|sms):/i;

export function classifyHref(raw: string | null | undefined): Link {
  /*
   * Strip whitespace anywhere, not just at the ends.
   *
   * A browser ignores spaces, tabs and newlines inside a scheme, so
   * "java\tscript:" and " javascript:" both run. Testing the trimmed string
   * alone would let both through, which is the whole trick.
   */
  const href = (raw ?? "").trim();
  const bare = href.replace(/[\s\u0000-\u001f]/g, "");
  if (!bare) return { kind: "unsafe", href: null, newTab: false };
  if (EXECUTES.test(bare)) return { kind: "unsafe", href: null, newTab: false };

  if (MESSAGING.test(bare)) return { kind: "mail", href, newTab: false };

  if (href.startsWith("#")) return { kind: "anchor", href, newTab: false };

  /*
   * An address starting with two slashes — or a slash and a backslash, which
   * browsers read the same way — inherits the current scheme and leaves the
   * site. It looks like an internal path and is not one.
   */
  if (/^\/[/\\]/.test(href)) return { kind: "external", href, newTab: true };

  if (href.startsWith("/")) return { kind: "internal", href, newTab: false };

  if (/^https?:\/\//i.test(href)) return { kind: "external", href, newTab: true };

  // A bare word like "pricing" or "page.html": treated as a path on this site,
  // which is what an author writing it almost certainly meant.
  if (/^[a-z0-9]/i.test(href) && !href.includes(":")) return { kind: "internal", href: `/${href}`, newTab: false };

  // Some other scheme entirely. Not known to be dangerous, not known to be
  // safe; left out rather than guessed at.
  return { kind: "unsafe", href: null, newTab: false };
}
