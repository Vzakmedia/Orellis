import { Component, type ReactNode } from 'react';
import { PublicWebsiteLink } from './website/PublicWebsiteLink';

const button = 'inline-flex min-h-11 items-center justify-center rounded-xl border px-5 py-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#946e14]';

/** No error payloads, tokens, or clinical data are sent to a logging provider. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-6 text-[#0A2240]">
        <section aria-labelledby="recovery-heading" className="w-full max-w-xl space-y-5 rounded-2xl border border-slate-200 bg-white p-6 sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-widest">Orellis Care Partners</p>
          <h1 id="recovery-heading" className="font-serif text-3xl font-semibold">Let’s get you back to your workspace.</h1>
          <p className="text-base leading-7 text-slate-700">This screen couldn’t finish displaying. Unsaved changes may be lost. If you just submitted a request, check its status before submitting again.</p>
          <div className="flex flex-wrap gap-3">
            <button className={`${button} border-[#0A2240] bg-[#0A2240] text-white`} onClick={() => window.location.reload()}>Reload this page</button>
            <PublicWebsiteLink className={`${button} border-slate-300 bg-white`}>Open public website</PublicWebsiteLink>
          </div>
          <p className="text-sm leading-6 text-slate-700">For urgent care needs, use your established agency contact process. For an emergency, call 911. This app is not an emergency service.</p>
        </section>
      </main>
    );
  }
}
