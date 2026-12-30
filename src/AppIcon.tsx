/** Shared 24px optical grid, rounded 1.8px strokes across every workspace. */
export function AppIcon({ name, className = '' }: { name: string; className?: string }) {
  const paths: Record<string, string> = {
    Home: 'm3 10 9-7 9 7M5 9v11h5v-6h4v6h5V9',
    Shifts: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2m2 10h3m4 0h3m-10 4h3',
    EVV: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    shield: 'm12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3m-4 9 3 3 5-6',
    user: 'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    arrow: 'M5 12h14m-5-5 5 5-5 5', chevron: 'm9 5 7 7-7 7',
    plus: 'M12 5v14M5 12h14',
    pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0m-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
    phone: 'm8 3 2 5-3 2a16 16 0 0 0 7 7l2-3 5 2v3a2 2 0 0 1-2 2C10 21 3 14 3 5a2 2 0 0 1 2-2h3',
    check: 'm5 12 4 4L19 6', close: 'm6 6 12 12M6 18 18 6',
    bolt: 'm13 2-9 12h7l-1 8 10-12h-8l1-8',
    file: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6m0 0v6h6M8 13h8m-8 4h6',
    fingerprint: 'M6 10a6 6 0 0 1 12 0v5M3 10a9 9 0 0 1 18 0M9 19v-9a3 3 0 0 1 6 0v10M6 14v6m6-9v11',
    heart: 'M20 5a5 5 0 0 0-8 1 5 5 0 0 0-8-1c-6 6 8 15 8 15S26 11 20 5',
    bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
    alert: 'm12 3 10 18H2L12 3m0 6v5m0 3h.01',
    camera: 'M8 5l2-2h4l2 2h4a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4m8 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    mail: 'M3 6l9 7 9-7M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2',
    edit: 'm15 5 4 4M4 20l5-1L20 8a3 3 0 0 0-4-4L5 15l-1 5',
    lock: 'M7 10V7a5 5 0 0 1 10 0v3M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2m6 5v2',
  };
  const aliases: Record<string, string> = { Credentials: 'shield', Profile: 'user', location: 'pin' };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`h-5 w-5 shrink-0 ${className}`}><path d={paths[aliases[name] || name] || paths.file} /></svg>;
}
