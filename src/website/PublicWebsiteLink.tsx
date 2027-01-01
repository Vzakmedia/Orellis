import type { ComponentPropsWithoutRef } from 'react';
import { siteOrigin } from './seo';

type Props = Omit<ComponentPropsWithoutRef<'a'>, 'href' | 'target' | 'rel'>;

export function PublicWebsiteLink(props: Props) {
  // A top-level external link lets Capacitor hand off to the system browser.
  // Web installs instead request a new tab so the workspace stays open.
  const native = typeof document !== 'undefined' && document.documentElement.dataset.orellisNative === 'true';
  const target = native ? '_self' : '_blank';
  return <a {...props} href={`${siteOrigin}/website`} target={target} rel="noopener noreferrer" />;
}
