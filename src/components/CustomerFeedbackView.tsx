import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Download,
  MessageSquare,
  Search,
  Shield,
  ShieldCheck,
  Star,
  Trash2,
} from 'lucide-react';
import {
  auth,
  firestoreDb,
  googleAuthProvider,
  signInWithPopup,
} from '../lib/firebase.ts';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors.ts';
import { downloadCsv } from '../lib/csv.ts';
import type { CustomerFeedbackRecord } from '../types.ts';

interface CustomerFeedbackViewProps {
  isOwner: boolean;
  isOnline: boolean;
}

export const CustomerFeedbackView: React.FC<CustomerFeedbackViewProps> = ({
  isOwner,
  isOnline,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [connectingGoogle, setConnectingGoogle] = useState(false);

  const [feedbackList, setFeedbackList] = useState<CustomerFeedbackRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [asyncError, setAsyncError] = useState<Error | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'reviewed'>('all');
  const [ratingFilter, setRatingFilter] = useState<number>(0);
  const [search, setSearch] = useState('');

  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (asyncError) {
    throw asyncError;
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!isOwner || !firebaseUser || !firebaseUser.emailVerified) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const feedbackQuery = query(
      collection(firestoreDb, 'customer_feedback'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(
      feedbackQuery,
      (snapshot) => {
        const items: CustomerFeedbackRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            customerName: String(data.customerName || 'Customer'),
            rating: Number(data.rating || 5),
            message: String(data.message || ''),
            orderRef: String(data.orderRef || ''),
            status: data.status === 'reviewed' ? 'reviewed' : 'new',
            adminReply: String(data.adminReply || ''),
            authorId: String(data.authorId || ''),
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });
        setFeedbackList(items);
        setReplyDrafts((prev) => {
          const next = { ...prev };
          for (const item of items) {
            if (next[item.id] === undefined) {
              next[item.id] = item.adminReply;
            }
          }
          return next;
        });
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'customer_feedback');
        } catch (wrapped: any) {
          setAsyncError(wrapped);
        }
      }
    );

    return () => unsubscribe();
  }, [isOwner, firebaseUser]);

  const stats = useMemo(() => {
    const total = feedbackList.length;
    const newCount = feedbackList.filter((f) => f.status === 'new').length;
    const reviewedCount = feedbackList.filter((f) => f.status === 'reviewed').length;
    const avgRating =
      total > 0
        ? feedbackList.reduce((sum, f) => sum + f.rating, 0) / total
        : 0;
    return { total, newCount, reviewedCount, avgRating };
  }, [feedbackList]);

  const filteredFeedback = useMemo(() => {
    const q = search.trim().toLowerCase();
    return feedbackList.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (ratingFilter > 0 && item.rating !== ratingFilter) return false;
      if (!q) return true;
      return (
        item.customerName.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        item.orderRef.toLowerCase().includes(q) ||
        item.adminReply.toLowerCase().includes(q)
      );
    });
  }, [feedbackList, statusFilter, ratingFilter, search]);

  if (!isOwner) {
    return (
      <div className="border border-zinc-800 bg-[#111114] p-8 max-w-2xl">
        <div className="flex items-center gap-2.5 text-[#D4AF37] mb-3">
          <Shield className="h-5 w-5" />
          <span className="text-xs font-medium">Restricted Area</span>
        </div>
        <h1 className="font-display text-xl font-semibold text-zinc-50">
          Admin Authority Required
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Only the verified InnoWear Admin / Owner account may review and respond to storefront
          customer feedback.
        </p>
      </div>
    );
  }

  const handleConnectGoogleAdmin = async () => {
    if (connectingGoogle) return;
    setConnectingGoogle(true);
    setActionError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to connect Google Admin session.');
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleSaveReview = async (
    item: CustomerFeedbackRecord,
    nextStatus: 'new' | 'reviewed'
  ) => {
    if (!isOnline || savingId) return;
    setActionError(null);
    setNotice(null);

    const trimmedReply = (replyDrafts[item.id] ?? item.adminReply).trim().slice(0, 600);
    setSavingId(item.id);
    try {
      try {
        await updateDoc(doc(firestoreDb, 'customer_feedback', item.id), {
          status: nextStatus,
          adminReply: trimmedReply,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `customer_feedback/${item.id}`);
      }
      setNotice(
        nextStatus === 'reviewed'
          ? `Marked feedback from ${item.customerName} as reviewed.`
          : `Reopened feedback from ${item.customerName}.`
      );
    } catch (err: any) {
      if (typeof err?.message === 'string' && err.message.startsWith('{')) {
        setAsyncError(err);
      } else {
        setActionError(err?.message || 'Unable to update feedback status.');
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleDeleteFeedback = async (id: string) => {
    if (!isOnline || deletingId) return;
    setActionError(null);
    setNotice(null);
    setDeletingId(id);
    try {
      try {
        await deleteDoc(doc(firestoreDb, 'customer_feedback', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `customer_feedback/${id}`);
      }
      setConfirmDeleteId(null);
      setNotice('Removed feedback entry from Firestore.');
    } catch (err: any) {
      if (typeof err?.message === 'string' && err.message.startsWith('{')) {
        setAsyncError(err);
      } else {
        setActionError(err?.message || 'Unable to remove feedback entry.');
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `innowear-customer-feedback-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Date', 'Customer', 'Rating', 'Order Ref', 'Status', 'Message', 'Admin Reply'],
      filteredFeedback.map((item) => [
        item.createdAt?.toDate ? item.createdAt.toDate().toISOString() : '',
        item.customerName,
        item.rating,
        item.orderRef,
        item.status,
        item.message,
        item.adminReply,
      ])
    );
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-zinc-800 pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#D4AF37] font-medium mb-1">
            Online Storefront · Firestore Reviews
          </p>
          <h1 className="font-display text-2xl font-semibold text-zinc-50">
            Customer Feedback & Ratings
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Live customer ratings and messages submitted through the Online Storefront.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredFeedback.length === 0}
          className="min-h-[40px] inline-flex items-center gap-2 border border-zinc-700 bg-[#111114] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] disabled:opacity-40 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Export CSV</span>
        </button>
      </div>

      {actionError && (
        <div
          role="alert"
          className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
        >
          {actionError}
        </div>
      )}

      {notice && (
        <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {!firebaseUser ? (
        <div className="border border-[#D4AF37]/40 bg-[#111114] p-6 space-y-4 max-w-xl">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-[#D4AF37] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-base font-semibold text-zinc-100">
                Connect Google Admin Session
              </h2>
              <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                You signed in with the local Admin password. Connect your verified Admin Google
                account (<span className="text-zinc-200">innowearfashioncollection.zy@gmail.com</span>
                ) to read and respond to live Firestore customer feedback.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={connectingGoogle || !isOnline}
            onClick={handleConnectGoogleAdmin}
            className="min-h-[42px] inline-flex items-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{connectingGoogle ? 'Connecting...' : 'Verify Admin Google Session'}</span>
          </button>
        </div>
      ) : (
        <>
          {/* Summary KPI Bar */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:divide-x divide-zinc-800">
            <div className="p-5">
              <p className="text-xs text-zinc-400">Average Rating</p>
              <div className="mt-2 flex items-center gap-2">
                <span className="font-mono-tabular text-2xl font-semibold text-[#D4AF37]">
                  {stats.avgRating.toFixed(1)}
                </span>
                <span className="text-xs text-zinc-500">/ 5.0</span>
                <Star className="h-4 w-4 fill-[#D4AF37] text-[#D4AF37]" />
              </div>
            </div>
            <div className="p-5">
              <p className="text-xs text-zinc-400">Total Submissions</p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold text-zinc-50">
                {stats.total}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-zinc-400">Pending Review</p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold text-amber-300">
                {stats.newCount}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-zinc-400">Reviewed</p>
              <p className="mt-2 font-mono-tabular text-2xl font-semibold text-emerald-400">
                {stats.reviewedCount}
              </p>
            </div>
          </section>

          {/* Filters */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'new', 'reviewed'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer capitalize ${
                    statusFilter === tab
                      ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F3E5AB]'
                      : 'border-zinc-800 bg-[#111114] text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {tab === 'all' ? 'All Feedback' : tab === 'new' ? 'Pending Review' : 'Reviewed'}
                </button>
              ))}

              <select
                value={ratingFilter}
                onChange={(e) => setRatingFilter(Number(e.target.value))}
                aria-label="Filter by star rating"
                className="min-h-[36px] border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs text-zinc-200 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value={0}>All Ratings</option>
                <option value={5}>5 Stars</option>
                <option value={4}>4 Stars</option>
                <option value={3}>3 Stars</option>
                <option value={2}>2 Stars</option>
                <option value={1}>1 Star</option>
              </select>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer, order ref, message..."
                className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] pl-9 pr-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
          </div>

          {/* Feedback Cards */}
          {loading ? (
            <div className="border border-zinc-800 bg-[#111114] p-8 text-xs text-zinc-400">
              Loading customer feedback from Firestore...
            </div>
          ) : filteredFeedback.length === 0 ? (
            <div className="border border-zinc-800 bg-[#111114] p-10 text-center space-y-2">
              <MessageSquare className="h-6 w-6 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-200">No feedback entries match</p>
              <p className="text-xs text-zinc-500">
                Storefront customer ratings and messages will appear here in real time.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredFeedback.map((item) => {
                const draftReply = replyDrafts[item.id] ?? item.adminReply;
                const createdLabel = item.createdAt?.toDate
                  ? item.createdAt.toDate().toLocaleString()
                  : 'Just now';

                return (
                  <article
                    key={item.id}
                    className="border border-zinc-800 bg-[#111114] p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-display text-sm font-semibold text-zinc-100">
                            {item.customerName}
                          </span>
                          <div className="flex items-center gap-0.5" aria-label={`${item.rating} stars`}>
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`h-3.5 w-3.5 ${
                                  star <= item.rating
                                    ? 'fill-[#D4AF37] text-[#D4AF37]'
                                    : 'text-zinc-700'
                                }`}
                              />
                            ))}
                          </div>
                          {item.orderRef && (
                            <span className="font-mono-tabular text-[11px] text-[#D4AF37] border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-2 py-0.5">
                              {item.orderRef}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono-tabular text-zinc-500">
                          Submitted {createdLabel}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[11px] font-medium px-2.5 py-1 border ${
                            item.status === 'reviewed'
                              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                              : 'border-amber-500/40 bg-amber-950/30 text-amber-200'
                          }`}
                        >
                          {item.status === 'reviewed' ? 'Reviewed' : 'Pending Review'}
                        </span>

                        {confirmDeleteId === item.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === item.id || !isOnline}
                              onClick={() => void handleDeleteFeedback(item.id)}
                              className="border border-red-500/60 bg-red-950/40 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-900/50 cursor-pointer"
                            >
                              {deletingId === item.id ? 'Removing...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!isOnline}
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Delete feedback from ${item.customerName}`}
                            className="p-1.5 text-zinc-500 hover:text-red-400 disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-zinc-200 leading-relaxed border-l-2 border-[#D4AF37]/40 pl-3.5">
                      {item.message}
                    </p>

                    <div className="border-t border-zinc-800/80 pt-3 space-y-2.5">
                      <label className="block text-[11px] font-medium text-zinc-400">
                        Admin Response / Note (visible to customer on storefront)
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <input
                          type="text"
                          maxLength={600}
                          disabled={!isOnline}
                          value={draftReply}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="Write a thank-you or resolution note..."
                          className="min-h-[38px] flex-1 border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                        />
                        <div className="flex items-center gap-2 shrink-0">
                          {item.status === 'new' ? (
                            <button
                              type="button"
                              disabled={!isOnline || savingId === item.id}
                              onClick={() => void handleSaveReview(item, 'reviewed')}
                              className="min-h-[38px] bg-[#D4AF37] px-4 py-1.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                            >
                              {savingId === item.id ? 'Saving...' : 'Save & Mark Reviewed'}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={!isOnline || savingId === item.id}
                                onClick={() => void handleSaveReview(item, 'reviewed')}
                                className="min-h-[38px] border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3.5 py-1.5 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                {savingId === item.id ? 'Saving...' : 'Update Reply'}
                              </button>
                              <button
                                type="button"
                                disabled={!isOnline || savingId === item.id}
                                onClick={() => void handleSaveReview(item, 'new')}
                                className="min-h-[38px] border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 hover:border-zinc-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                Reopen
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
