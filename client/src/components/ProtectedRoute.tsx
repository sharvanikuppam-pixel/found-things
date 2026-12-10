import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute({
  children,
  requireAdmin = false,
}: {
  children: ReactNode;
  requireAdmin?: boolean;
}) {
  const { firebaseUser, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-center" role="status">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-brand-blue border-t-transparent" />
        <p className="mt-4 text-sm font-medium text-slate-600">
          Verifying your session...
        </p>
      </div>
    );
  }

  if (!firebaseUser) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (requireAdmin && profile?.role !== 'admin') {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-2xl border border-rose-200 bg-white p-8 shadow-card">
          <h1 className="text-xl font-bold text-navy-900">Administrator Access Required</h1>
          <p className="mt-2 text-sm text-slate-600">
            Your account does not have administrator permissions to view this console.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
