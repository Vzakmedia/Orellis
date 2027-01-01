import type { ComponentPropsWithoutRef } from 'react';
import { siteOrigin } from './seo';

type Props = Omit<ComponentPropsWithoutRef<'a'>, 'href' | 'target' | 'rel'>;

export function BrowserLink({ href, ...props }: Props & { href: string | undefined }) {
  // A top-level external link lets Capacitor hand off to the system browser.
  // Web installs instead request a new tab so the workspace stays open.
  const native = typeof document !== 'undefined' && document.documentElement.dataset.orellisNative === 'true';
  const target = native ? '_self' : '_blank';
  try {
    const url = new URL(href ?? '');
    if (url.protocol === 'https:' && !url.username && !url.password && (!native || url.hostname !== 'localhost')) {
      return <a {...props} href={url.href} target={target} rel="noopener noreferrer" />;
    }
  } catch { /* An invalid saved URL is displayed as text, not as a link. */ }
  return <span className={props.className}>{props.children}</span>;
}

export function PublicWebsiteLink({ sitePath = '/website', ...props }: Props & { sitePath?: string }) {
  const path = /^\/website(?:[/?#]|$)/i.test(sitePath) ? sitePath : '/website';
  return <BrowserLink {...props} href={`${siteOrigin}${path}`} />;
}
