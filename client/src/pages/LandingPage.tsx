import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BellRing,
  Camera,
  CheckCircle2,
  EyeOff,
  Lock,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { PublicItemReport, PublicPlatformStats } from '@lost-found/shared';
import { ClaimModal } from '../components/ClaimModal';
import { ItemCard } from '../components/ItemCard';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Report Lost or Found',
    description:
      'Submit item details, date/time, approximate location, and an optional photo with strict contact privacy.',
    icon: Camera,
  },
  {
    step: '02',
    title: 'Gemini Multimodal Analysis',
    description:
      'Google Gemini analyzes uploaded photos into structured JSON—colors, shape, brand (if visible), and uncertainty notes.',
    icon: Sparkles,
  },
  {
    step: '03',
    title: 'Explainable Matching Engine',
    description:
      'Our weighted scoring engine compares 7 signals and shows clear similarities, differences, and a 0–100 confidence score.',
    icon: Scale,
  },
  {
    step: '04',
    title: 'Verified Handover',
    description:
      'Claimants submit private identifying details reviewed by administrators before any handover or recovery confirmation.',
    icon: ShieldCheck,
  },
];

const PLATFORM_FEATURES = [
  {
    title: 'Honest AI Identification',
    description:
      'AI flags uncertainty on blurry or generic objects and never treats visual similarity as ownership proof.',
    icon: Sparkles,
  },
  {
    title: 'Sensitive Location Redaction',
    description:
      'Wallets, electronics, IDs, keys, and jewelry automatically hide exact spot details from public listings.',
    icon: EyeOff,
  },
  {
    title: 'Private Verification Vault',
    description:
      'Verification answers (serial numbers, hidden marks, contents) are restricted strictly to claimants and admins.',
    icon: Lock,
  },
  {
    title: 'Real-Time Notification Center',
    description:
      'Instant alerts when potential matches emerge, claims are submitted, reviewed, or items are recovered.',
    icon: BellRing,
  },
];

export function LandingPage() {
  const { firebaseUser } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<PublicPlatformStats | null>(null);
  const [recentItems, setRecentItems] = useState<PublicItemReport[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [claimTarget, setClaimTarget] = useState<PublicItemReport | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [statsRes, itemsRes] = await Promise.allSettled([
          api.getPublicStats(),
          api.listItems(),
        ]);
        if (!active) return;
        if (statsRes.status === 'fulfilled') setStats(statsRes.value.stats);
        if (itemsRes.status === 'fulfilled') {
          setRecentItems(itemsRes.value.items.slice(0, 3));
        }
      } finally {
        if (active) setLoadingData(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleRequestClaim = (item: PublicItemReport) => {
    if (!firebaseUser) {
      navigate('/login', { state: { from: '/browse' } });
      return;
    }
    setClaimTarget(item);
  };

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-navy-900 text-white">
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, #06b6d4 0%, transparent 45%), radial-gradient(circle at 80% 70%, #2563eb 0%, transparent 45%)',
          }}
          aria-hidden="true"
        />

        <div className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-navy-800/80 px-3.5 py-1.5 text-xs font-semibold text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Powered by Google Gemini Multimodal AI &amp; Firebase</span>
              </div>

              <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
                Reuniting Lost Belongings with{' '}
                <span className="bg-gradient-to-r from-cyan-300 to-blue-400 bg-clip-text text-transparent">
                  Explainable AI
                </span>
              </h1>

              <p className="mt-6 max-w-2xl text-lg leading-relaxed text-slate-300">
                Traditional lost-and-found boards bury reports in unsearchable text.{' '}
                <strong className="text-white">Lost &amp; Found Detective</strong> uses
                multimodal AI vision, 7-signal weighted matching, and administrator-verified
                claims to reconnect owners and finders safely—without exposing private data.
              </p>

              <div className="mt-8 flex flex-wrap gap-4">
                <Link
                  to="/report/lost"
                  className="inline-flex items-center gap-2 rounded-xl bg-brand-blue px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-blue-900/40 transition hover:bg-blue-800"
                >
                  <Search className="h-4 w-4" aria-hidden="true" />
                  Report Lost Item
                </Link>
                <Link
                  to="/report/found"
                  className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/50 bg-navy-800 px-6 py-3.5 text-sm font-semibold text-cyan-200 transition hover:bg-navy-700 hover:text-white"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Report Found Item
                </Link>
                <Link
                  to="/browse"
                  className="inline-flex items-center gap-1.5 rounded-xl px-4 py-3.5 text-sm font-semibold text-slate-200 transition hover:text-cyan-300"
                >
                  Browse Reports
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Live Statistics Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-navy-700 bg-navy-800/80 p-6 shadow-elevated backdrop-blur">
                <div className="flex items-center justify-between border-b border-navy-700 pb-4">
                  <h2 className="text-sm font-bold uppercase tracking-wider text-cyan-300">
                    Live Platform Telemetry
                  </h2>
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    Firestore Live
                  </span>
                </div>

                {loadingData ? (
                  <div className="mt-6 grid grid-cols-2 gap-4" role="status">
                    {[1, 2, 3, 4].map((i) => (
                      <div
                        key={i}
                        className="h-20 animate-pulse rounded-xl bg-navy-700/60"
                      />
                    ))}
                  </div>
                ) : stats ? (
                  <dl className="mt-6 grid grid-cols-2 gap-4">
                    <div className="rounded-xl bg-navy-900/70 p-4">
                      <dt className="text-xs font-medium text-slate-400">Total Reports</dt>
                      <dd className="mt-1 text-3xl font-extrabold text-white">
                        {stats.totalReports}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-navy-900/70 p-4">
                      <dt className="text-xs font-medium text-slate-400">
                        Potential Matches
                      </dt>
                      <dd className="mt-1 text-3xl font-extrabold text-cyan-300">
                        {stats.potentialMatches}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-navy-900/70 p-4">
                      <dt className="text-xs font-medium text-slate-400">
                        Active Lost / Found
                      </dt>
                      <dd className="mt-1 text-2xl font-bold text-white">
                        {stats.lostItems} <span className="text-slate-500">/</span>{' '}
                        {stats.foundItems}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-navy-900/70 p-4">
                      <dt className="text-xs font-medium text-slate-400">
                        Items Recovered
                      </dt>
                      <dd className="mt-1 text-3xl font-extrabold text-emerald-400">
                        {stats.recoveredItems}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <div className="mt-6 rounded-xl border border-navy-700 bg-navy-900/60 p-4 text-sm text-slate-300">
                    Connect Firestore environment variables to display live community
                    recovery metrics.
                  </div>
                )}

                {!firebaseUser && (
                  <div className="mt-6 flex items-center justify-between gap-3 rounded-xl bg-navy-900/90 p-4">
                    <p className="text-xs text-slate-300">
                      Create an account to receive automatic AI match alerts.
                    </p>
                    <Link
                      to="/register"
                      className="shrink-0 rounded-lg bg-brand-cyan px-3.5 py-2 text-xs font-bold text-navy-950 hover:bg-cyan-300"
                    >
                      Get Started
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-brand-blue">
            Workflow
          </p>
          <h2 className="mt-2 text-3xl font-extrabold text-navy-900">
            How Lost &amp; Found Detective Works
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600">
            Every step combines intelligent automation with human accountability so
            belongings return to their verified owner.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {HOW_IT_WORKS_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="relative rounded-2xl border border-slate-200 bg-white p-6 shadow-card"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-cyan-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-navy-800">
                    {item.step}
                  </span>
                </div>
                <h3 className="mt-5 text-base font-bold text-navy-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Security & Intelligence Features */}
      <section className="border-y border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-brand-blue">
              Architecture &amp; Safeguards
            </p>
            <h2 className="mt-2 text-3xl font-extrabold text-navy-900">
              Built for Accuracy, Privacy, and Trust
            </h2>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-2">
            {PLATFORM_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="flex gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-6"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-brand-blue">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-navy-900">{feat.title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      {feat.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Recent Public Reports */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-brand-blue">
              Community Board
            </p>
            <h2 className="mt-1 text-2xl font-extrabold text-navy-900">
              Recent Sanitized Reports
            </h2>
          </div>
          <Link
            to="/browse"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-blue hover:text-blue-700"
          >
            View all reports
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {loadingData ? (
          <div className="mt-8 grid gap-6 md:grid-cols-3" role="status">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-80 animate-pulse rounded-2xl bg-slate-200" />
            ))}
          </div>
        ) : recentItems.length > 0 ? (
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {recentItems.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                currentUserId={firebaseUser?.uid}
                onRequestVerification={handleRequestClaim}
              />
            ))}
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-medium text-slate-600">
              No active public reports yet. Be the first to report a lost or found item.
            </p>
            <div className="mt-4 flex justify-center gap-3">
              <Link
                to="/report/lost"
                className="rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Report Lost Item
              </Link>
              <Link
                to="/report/found"
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-navy-900"
              >
                Report Found Item
              </Link>
            </div>
          </div>
        )}
      </section>

      {claimTarget && (
        <ClaimModal
          foundItem={claimTarget}
          onClose={() => setClaimTarget(null)}
          onSubmitted={() => {}}
        />
      )}
    </div>
  );
}
