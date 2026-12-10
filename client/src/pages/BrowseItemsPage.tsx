import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Search, SlidersHorizontal } from 'lucide-react';
import {
  ITEM_CATEGORIES,
  type PaginationMeta,
  type PublicItemReport,
} from '@lost-found/shared';
import { ClaimModal } from '../components/ClaimModal';
import { ItemCard } from '../components/ItemCard';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';

const PAGE_SIZE = 9;

export function BrowseItemsPage() {
  const { firebaseUser } = useAuth();
  const navigate = useNavigate();

  const [items, setItems] = useState<PublicItemReport[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [cursorHistory, setCursorHistory] = useState<string[]>([]);
  const [currentCursor, setCurrentCursor] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [claimTarget, setClaimTarget] = useState<PublicItemReport | null>(null);

  const resetPagination = () => {
    setPage(1);
    setCursorHistory([]);
    setCurrentCursor(undefined);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listItems({
        type: typeFilter === 'all' ? undefined : typeFilter,
        category: categoryFilter || undefined,
        search: debouncedSearch || undefined,
        cursor: currentCursor,
        page,
        limit: PAGE_SIZE,
      });
      setItems(res.items);
      setPagination(res.pagination ?? null);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to load reports right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [typeFilter, categoryFilter, debouncedSearch, currentCursor, page]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    resetPagination();
    setDebouncedSearch(searchQuery.trim());
  };

  const handleRequestClaim = useCallback(
    (item: PublicItemReport) => {
      if (!firebaseUser) {
        navigate('/login', { state: { from: '/browse' } });
        return;
      }
      setClaimTarget(item);
    },
    [firebaseUser, navigate]
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand-blue">
            Public Directory
          </p>
          <h1 className="mt-1 text-3xl font-extrabold text-navy-900">
            Browse Lost &amp; Found Reports
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Sensitive item locations and private identifying traits remain protected.
          </p>
        </div>
        {pagination && (
          <p className="text-xs font-semibold text-slate-600" aria-live="polite">
            Showing {items.length} of {pagination.total} report
            {pagination.total === 1 ? '' : 's'}
          </p>
        )}
      </div>

      {/* Filters */}
      <form
        onSubmit={handleSearchSubmit}
        className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-card sm:grid-cols-12"
        aria-label="Filter item reports"
      >
        <div className="relative sm:col-span-5">
          <Search
            className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              resetPagination();
            }}
            placeholder="Search by item name, area, or description..."
            aria-label="Search reports"
            className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm text-navy-900 focus:border-brand-blue"
          />
        </div>

        <div className="sm:col-span-3">
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'all' | 'lost' | 'found');
              resetPagination();
            }}
            aria-label="Filter by report type"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
          >
            <option value="all">All Reports (Lost &amp; Found)</option>
            <option value="lost">Lost Items Only</option>
            <option value="found">Found Items Only</option>
          </select>
        </div>

        <div className="sm:col-span-3">
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              resetPagination();
            }}
            aria-label="Filter by category"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-navy-900 focus:border-brand-blue"
          >
            <option value="">All Categories</option>
            {ITEM_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          aria-label="Apply filters"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 sm:col-span-1"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span className="sm:sr-only">Filter</span>
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div
          className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
          role="status"
          aria-label="Loading lost and found reports"
        >
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-80 animate-pulse rounded-2xl bg-slate-200" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <p className="text-base font-semibold text-navy-900">
            No matching reports found
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Try clearing your search filters or check back later.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                headingLevel="h2"
                currentUserId={firebaseUser?.uid}
                onRequestVerification={handleRequestClaim}
              />
            ))}
          </div>

          {pagination && (pagination.totalPages > 1 || pagination.hasMore || page > 1) && (
            <nav
              className="mt-10 flex items-center justify-center gap-3"
              aria-label="Report pages"
            >
              <button
                type="button"
                onClick={() => {
                  const prevStack = [...cursorHistory];
                  const prevCursor = prevStack.pop();
                  setCursorHistory(prevStack);
                  setCurrentCursor(prevCursor);
                  setPage((p) => Math.max(1, p - 1));
                }}
                disabled={page <= 1}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-50"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </button>
              <span className="text-xs font-semibold text-slate-700">
                Page {page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (pagination.nextCursor) {
                    setCursorHistory((prev) =>
                      currentCursor ? [...prev, currentCursor] : prev
                    );
                    setCurrentCursor(pagination.nextCursor);
                  }
                  setPage((p) => p + 1);
                }}
                disabled={!pagination.hasMore}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-50"
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </nav>
          )}
        </>
      )}

      {claimTarget && (
        <ClaimModal
          foundItem={claimTarget}
          onClose={() => setClaimTarget(null)}
          onSubmitted={() => void loadItems()}
        />
      )}
    </div>
  );
}
