import { Link } from 'react-router-dom';
import { CheckCircle2, Sparkles } from 'lucide-react';
import type {
  AgentWorkflowStep,
  EnrichedMatchView,
  ItemType,
  PublicItemReport,
} from '@lost-found/shared';

export function ReportSuccessView({
  type,
  item,
  matchesCreated,
  workflowTrace,
}: {
  type: ItemType;
  item: PublicItemReport;
  matchesCreated: EnrichedMatchView[];
  workflowTrace?: AgentWorkflowStep[];
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-emerald-200 bg-white p-8 shadow-elevated">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              Report Recorded
            </p>
            <h1 className="text-2xl font-extrabold text-navy-900">
              {type === 'lost' ? 'Lost Item' : 'Found Item'} Report Published
            </h1>
          </div>
        </div>

        <p className="mt-4 text-sm text-slate-700">
          <strong>{item.itemName}</strong> ({item.category}) has been saved securely and
          evaluated by the Intelligent Matching Engine.
        </p>

        {item.aiAnalysis && (
          <div className="mt-6 rounded-xl border border-cyan-200 bg-cyan-50/50 p-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy-900">
              <Sparkles className="h-4 w-4 text-brand-blue" aria-hidden="true" />
              Gemini Vision Analysis ({item.aiAnalysis.confidence} confidence)
            </div>
            <p className="mt-1.5 text-sm text-navy-900">
              {item.aiAnalysis.structuredSummary}
            </p>
            <p className="mt-1 text-xs text-slate-700">
              <strong>Uncertainty notes:</strong> {item.aiAnalysis.uncertaintyNotes}
            </p>
            <p className="mt-2 text-[11px] font-medium text-slate-600">
              {item.aiAnalysis.disclaimer}
            </p>
          </div>
        )}

        {workflowTrace && workflowTrace.length > 0 && (
          <div className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Agentic Workflow Execution Trace
            </h2>
            <ul className="mt-2.5 space-y-2 text-xs text-slate-700">
              {workflowTrace.map((step) => (
                <li key={step.agent} className="flex items-start justify-between gap-3">
                  <span>
                    <strong className="text-navy-900">{step.agent}:</strong>{' '}
                    {step.summary}
                  </span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-navy-800">
                    {step.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h2 className="text-sm font-bold text-navy-900">
            Immediate Matching Engine Results
          </h2>
          {matchesCreated.length > 0 ? (
            <p className="mt-1 text-sm text-emerald-800">
              We found <strong>{matchesCreated.length}</strong> potential match
              {matchesCreated.length > 1 ? 'es' : ''} (top score:{' '}
              <strong>{matchesCreated[0].match.score}%</strong>)! Review the breakdown and
              similarities on your Match Results page.
            </p>
          ) : (
            <p className="mt-1 text-sm text-slate-600">
              No immediate matches exceeded the confidence threshold yet. You will receive
              an in-app notification automatically if a matching report is submitted.
            </p>
          )}
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            to="/matches"
            className="rounded-xl bg-brand-blue px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800"
          >
            View Match Results
          </Link>
          <Link
            to="/dashboard"
            className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-navy-900 hover:bg-slate-50"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
