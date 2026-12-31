export const mobileLaunchLayout = 'grid min-h-[100dvh] place-items-center bg-white px-6 py-10 text-center text-navy';
export const mobileLaunchName = 'font-serif text-2xl font-bold leading-tight sm:text-3xl';
export const mobileLaunchStatus = 'mt-3 text-sm font-semibold leading-6 text-slate-600';
export const mobileLaunchMessage = 'Opening your workspace…';
export const mobileLaunchHold = 950;

export function isWorkspaceLaunch(pathname: string, search: string, hash: string) {
  return (pathname === '/workspace' || pathname === '/workspace/') && !search && !hash;
}

export function renderStaticMobileLaunch(target: 'native' | 'installed') {
  return `<main class="${mobileLaunchLayout}" data-${target}-launch="static">
    <div class="w-full max-w-sm">
      <div class="mb-5 flex h-40 items-center justify-center"><picture>
        <source type="image/webp" srcset="/images/orellis-emblem.webp">
        <img src="/images/orellis-emblem.png" alt="" width="160" height="136">
      </picture></div>
      <p class="${mobileLaunchName}">Orellis Care Partners</p>
      <p role="status" class="${mobileLaunchStatus}">${mobileLaunchMessage}</p>
    </div>
  </main>`;
}

export function renderInstalledLaunchBootstrap() {
  // In a normal tab the template remains inert (including the logo image).
  // Render it before the app chunk is loaded only for a plain Home Screen open.
  return `<template id="orellis-installed-launch">${renderStaticMobileLaunch('installed')}</template>
  <script>
  if (!location.search && !location.hash && (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true)) {
    document.getElementById('root').append(document.getElementById('orellis-installed-launch').content.cloneNode(true));
  }
  </script>`;
}
