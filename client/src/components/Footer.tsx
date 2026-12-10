import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-navy-950 text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2 text-white">
              <ShieldCheck className="h-5 w-5 text-brand-cyan" aria-hidden="true" />
              <span className="text-base font-bold">Lost &amp; Found Detective</span>
            </div>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-400">
              Connecting lost belongings with rightful owners through multimodal Google
              Gemini analysis, explainable weighted matching, and privacy-first human
              verification.
            </p>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-white">
              Platform
            </h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link to="/browse" className="hover:text-cyan-300">
                  Browse Active Reports
                </Link>
              </li>
              <li>
                <Link to="/report/lost" className="hover:text-cyan-300">
                  Report Lost Item
                </Link>
              </li>
              <li>
                <Link to="/report/found" className="hover:text-cyan-300">
                  Report Found Item
                </Link>
              </li>
              <li>
                <Link to="/matches" className="hover:text-cyan-300">
                  Match Results
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-white">
              Trust &amp; Safety
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-400">
              <li>AI is assistive only—never sole proof of ownership</li>
              <li>Sensitive item locations stay redacted publicly</li>
              <li>Private verification reviewed by administrators</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-navy-800 pt-6 text-xs text-slate-400 sm:flex-row">
          <p>&copy; {new Date().getFullYear()} Lost &amp; Found Detective. Built for Google Cloud Run.</p>
          <p>Powered by Firebase &amp; Google Gemini API</p>
        </div>
      </div>
    </footer>
  );
}
