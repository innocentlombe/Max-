import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { CheckCircle2, MessageSquarePlus, Send, ShieldCheck, Star } from 'lucide-react';
import {
  auth,
  firestoreDb,
  googleAuthProvider,
  signInWithPopup,
} from '../lib/firebase.ts';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors.ts';
import type { CustomerFeedbackRecord } from '../types.ts';

interface StorefrontFeedbackSectionProps {
  defaultCustomerName?: string;
  defaultOrderRef?: string;
  businessName?: string;
}

const RATING_LABELS: Record<number, string> = {
  1: 'Needs Improvement',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

export const StorefrontFeedbackSection: React.FC<StorefrontFeedbackSectionProps> = ({
  defaultCustomerName = '',
  defaultOrderRef = '',
  businessName = 'InnoWear Fashion Collection',
}) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [signingIn, setSigningIn] = useState(false);

  const [customerName, setCustomerName] = useState(defaultCustomerName);
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [orderRef, setOrderRef] = useState(defaultOrderRef);
  const [message, setMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  const [myFeedback, setMyFeedback] = useState<CustomerFeedbackRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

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
    if (!customerName && (defaultCustomerName || firebaseUser?.displayName)) {
      setCustomerName((defaultCustomerName || firebaseUser?.displayName || '').slice(0, 100));
    }
  }, [defaultCustomerName, firebaseUser?.displayName, customerName]);

  useEffect(() => {
    if (defaultOrderRef && !orderRef) {
      setOrderRef(defaultOrderRef.slice(0, 60));
    }
  }, [defaultOrderRef, orderRef]);

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setMyFeedback([]);
      setLoadingHistory(false);
      return;
    }

    setLoadingHistory(true);
    const feedbackQuery = query(
      collection(firestoreDb, 'customer_feedback'),
      where('authorId', '==', firebaseUser.uid)
    );

    const unsub = onSnapshot(
      feedbackQuery,
      (snapshot) => {
        const items: CustomerFeedbackRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            customerName: String(data.customerName || ''),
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
        items.sort((a, b) => {
          const aTime = a.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
          const bTime = b.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
          return bTime - aTime;
        });
        setMyFeedback(items);
        setLoadingHistory(false);
      },
      (err) => {
        setLoadingHistory(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'customer_feedback');
        } catch (wrapped: any) {
          setAsyncError(wrapped);
        }
      }
    );

    return () => unsub();
  }, [firebaseUser]);

  const handleGoogleVerify = async () => {
    if (signingIn) return;
    setSigningIn(true);
    setFormError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to sign in with Google right now.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitSuccess(null);

    const user = auth.currentUser;
    if (!user || !user.emailVerified) {
      setFormError('Please sign in with a verified Google account to submit feedback.');
      return;
    }

    const trimmedName = customerName.trim().slice(0, 100);
    const trimmedMessage = message.trim();
    const trimmedOrderRef = orderRef.trim().slice(0, 60);
    const intRating = Math.trunc(Number(rating));

    if (!trimmedName || trimmedName.length < 1 || trimmedName.length > 100) {
      setFormError('Please enter your name (1–100 characters).');
      return;
    }
    if (!Number.isInteger(intRating) || intRating < 1 || intRating > 5) {
      setFormError('Select a star rating between 1 and 5.');
      return;
    }
    if (trimmedMessage.length < 3 || trimmedMessage.length > 1000) {
      setFormError('Feedback message must be between 3 and 1000 characters.');
      return;
    }

    setSubmitting(true);
    try {
      try {
        await addDoc(collection(firestoreDb, 'customer_feedback'), {
          customerName: trimmedName,
          rating: intRating,
          message: trimmedMessage,
          orderRef: trimmedOrderRef,
          status: 'new',
          adminReply: '',
          authorId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'customer_feedback');
      }

      setMessage('');
      setOrderRef('');
      setRating(5);
      setSubmitSuccess(
        `Thank you, ${trimmedName}! Your ${intRating}-star feedback has been sent to the ${businessName} team.`
      );
    } catch (err: any) {
      if (typeof err?.message === 'string' && err.message.startsWith('{')) {
        setAsyncError(err);
      } else {
        setFormError(err?.message || 'Unable to submit feedback right now.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const activeRating = hoverRating ?? rating;

  return (
    <section
      id="customer-feedback"
      className="mt-12 border border-zinc-800 bg-[#111114] p-6 sm:p-8"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-5">
          <div className="border-b border-zinc-800 pb-4">
            <div className="flex items-center gap-2 text-[#D4AF37] text-xs font-medium mb-1">
              <MessageSquarePlus className="h-4 w-4" />
              <span>Customer Feedback</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-zinc-50">
              Share Your Shopping Experience
            </h2>
            <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
              Rate your {businessName} garments, delivery speed, or store service. All reviews go
              directly to our executive dashboard.
            </p>
          </div>

          {formError && (
            <div
              role="alert"
              className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200"
            >
              {formError}
            </div>
          )}

          {submitSuccess && (
            <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>{submitSuccess}</span>
            </div>
          )}

          {!firebaseUser ? (
            <div className="border border-[#D4AF37]/30 bg-[#09090B] p-6 space-y-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 text-[#D4AF37] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-zinc-100">
                    Verify with Google to Submit Feedback
                  </p>
                  <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                    Sign in once with your Google account so we can attach your verified rating and
                    show you replies from the InnoWear Admin team.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleVerify}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Star className="h-4 w-4" />
                <span>{signingIn ? 'Connecting...' : 'Sign in with Google to Rate Us'}</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-2">
                  Your Rating *
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1" role="radiogroup" aria-label="Star rating">
                    {[1, 2, 3, 4, 5].map((value) => {
                      const filled = value <= activeRating;
                      return (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={rating === value}
                          aria-label={`${value} star${value > 1 ? 's' : ''}`}
                          onMouseEnter={() => setHoverRating(value)}
                          onMouseLeave={() => setHoverRating(null)}
                          onClick={() => setRating(value)}
                          className="p-1.5 transition-transform hover:scale-110 cursor-pointer"
                        >
                          <Star
                            className={`h-6 w-6 ${
                              filled
                                ? 'fill-[#D4AF37] text-[#D4AF37]'
                                : 'text-zinc-600 hover:text-zinc-400'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs font-medium text-[#F3E5AB]">
                    {activeRating} / 5 · {RATING_LABELS[activeRating]}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Chanda Mwansa"
                    className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Order Ref (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={orderRef}
                    onChange={(e) => setOrderRef(e.target.value)}
                    placeholder="e.g. IW-WEB-..."
                    className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-xs text-zinc-100 font-mono-tabular focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-zinc-300">
                    Your Feedback Message *
                  </label>
                  <span className="text-[11px] font-mono-tabular text-zinc-500">
                    {message.length}/1000
                  </span>
                </div>
                <textarea
                  required
                  rows={4}
                  minLength={3}
                  maxLength={1000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us about fabric quality, fit, delivery, or how we can serve you better..."
                  className="w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-[11px] text-zinc-500">
                  Verified as{' '}
                  <span className="text-zinc-300">{firebaseUser.email || firebaseUser.uid}</span>
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] inline-flex items-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{submitting ? 'Sending...' : 'Submit Feedback'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Customer's Own Submitted Feedback & Admin Replies */}
        <div className="lg:col-span-5 border border-zinc-800 bg-[#09090B] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
            <h3 className="font-display text-sm font-semibold text-zinc-100">
              Your Recent Submissions
            </h3>
            <span className="font-mono-tabular text-[11px] text-zinc-500">
              {myFeedback.length}
            </span>
          </div>

          {!firebaseUser ? (
            <p className="text-xs text-zinc-500 leading-relaxed">
              Sign in with Google on the left to view your submitted ratings and replies from the
              InnoWear team.
            </p>
          ) : loadingHistory ? (
            <p className="text-xs text-zinc-500">Loading your feedback...</p>
          ) : myFeedback.length === 0 ? (
            <p className="text-xs text-zinc-500 leading-relaxed">
              You have not submitted any feedback yet. Leave a rating to let us know how we did!
            </p>
          ) : (
            <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
              {myFeedback.map((item) => (
                <div
                  key={item.id}
                  className="border border-zinc-800/90 bg-[#111114] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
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
                    <span
                      className={`text-[10px] font-medium px-2 py-0.5 border ${
                        item.status === 'reviewed'
                          ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                          : 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3E5AB]'
                      }`}
                    >
                      {item.status === 'reviewed' ? 'Reviewed' : 'Pending Review'}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-200 leading-relaxed">{item.message}</p>

                  {item.orderRef && (
                    <p className="font-mono-tabular text-[10px] text-zinc-500">
                      Order: {item.orderRef}
                    </p>
                  )}

                  {item.adminReply && (
                    <div className="border-t border-zinc-800 pt-2 mt-2">
                      <p className="text-[10px] font-medium text-[#D4AF37]">InnoWear Reply</p>
                      <p className="text-xs text-zinc-300 mt-0.5 leading-relaxed">
                        {item.adminReply}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
