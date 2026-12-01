import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  LogIn,
  LogOut,
  Search,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {
  auth,
  firestoreDb,
  googleAuthProvider,
  signInWithPopup,
} from '../lib/firebase.ts';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors.ts';
import { downloadCsv } from '../lib/csv.ts';
import { getRoleDisplayLabel } from '../lib/roles.ts';
import type {
  Profile,
  StaffAttendanceRecord,
  StaffAttendanceRole,
} from '../types.ts';

interface EmployeeAttendanceTabProps {
  profile?: Profile;
  isOwner: boolean;
  isOnline: boolean;
}

const CEO_EMAIL = 'innowearfashioncollection.zy@gmail.com';
const VALID_STAFF_ROLES: StaffAttendanceRole[] = [
  'owner',
  'manager',
  'accountant',
  'cashier',
  'stock_controller',
  'customer_support',
  'auditor',
  'viewer',
];
const VALID_UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function getLocalShiftDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toJsDate(value: any): Date | null {
  if (!value) return null;
  if (typeof value?.toDate === 'function') {
    return value.toDate();
  }
  if (typeof value?.seconds === 'number') {
    return new Date(value.seconds * 1000);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateTime(value: any): string {
  const date = toJsDate(value);
  if (!date) return 'Pending server sync...';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatTimeOnly(value: any): string {
  const date = toJsDate(value);
  if (!date) return 'Syncing...';
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function calculateDurationMinutes(startVal: any, endVal: any, nowMs: number): number | null {
  const start = toJsDate(startVal);
  if (!start) return null;
  const end = endVal ? toJsDate(endVal) : new Date(nowMs);
  if (!end) return null;
  const diffMs = Math.max(0, end.getTime() - start.getTime());
  return Math.round(diffMs / 60000);
}

function formatDuration(minutes: number | null): string {
  if (minutes === null) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

function sanitizeRole(role?: string): StaffAttendanceRole {
  if (role && (VALID_STAFF_ROLES as string[]).includes(role)) {
    return role as StaffAttendanceRole;
  }
  return 'auditor';
}

function formatRoleLabel(role: string): string {
  return getRoleDisplayLabel(role);
}

export const EmployeeAttendanceTab: React.FC<EmployeeAttendanceTabProps> = ({
  profile,
  isOwner,
  isOnline,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const [connectingGoogle, setConnectingGoogle] = useState(false);

  const [records, setRecords] = useState<StaffAttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [asyncError, setAsyncError] = useState<Error | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [checkInNote, setCheckInNote] = useState('');
  const [checkOutNote, setCheckOutNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [dateFilter, setDateFilter] = useState<string>(() => getLocalShiftDate());
  const [statusFilter, setStatusFilter] = useState<'all' | 'checked_in' | 'checked_out'>('all');
  const [search, setSearch] = useState('');

  if (asyncError) {
    throw asyncError;
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return () => unsub();
  }, []);

  const isCeoFirebase =
    Boolean(firebaseUser?.emailVerified) &&
    firebaseUser?.email?.toLowerCase() === CEO_EMAIL;
  const canViewAllTeam = isOwner && isCeoFirebase;

  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified || !VALID_UID_REGEX.test(firebaseUser.uid)) {
      setLoading(false);
      setRecords([]);
      return;
    }

    setLoading(true);
    const attendanceRef = collection(firestoreDb, 'staff_attendance');
    const attendanceQuery = canViewAllTeam
      ? query(attendanceRef, orderBy('checkInAt', 'desc'))
      : query(attendanceRef, where('staffUid', '==', firebaseUser.uid));

    const unsubscribe = onSnapshot(
      attendanceQuery,
      (snapshot) => {
        const items: StaffAttendanceRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            staffUid: String(data.staffUid || ''),
            staffName: String(data.staffName || 'Staff Member'),
            staffRole: sanitizeRole(data.staffRole),
            shiftDate: String(data.shiftDate || ''),
            status: data.status === 'checked_out' ? 'checked_out' : 'checked_in',
            checkInNote: String(data.checkInNote || ''),
            checkOutNote: String(data.checkOutNote || ''),
            checkInAt: data.checkInAt,
            checkOutAt: data.checkOutAt ?? null,
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        });

        items.sort((a, b) => {
          const aTime = toJsDate(a.checkInAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
          const bTime = toJsDate(b.checkInAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
          return bTime - aTime;
        });

        setRecords(items);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, 'staff_attendance');
        } catch (wrapped: any) {
          setAsyncError(wrapped);
        }
      }
    );

    return () => unsubscribe();
  }, [firebaseUser, canViewAllTeam]);

  const activeOpenShift = useMemo(() => {
    if (!firebaseUser) return null;
    return (
      records.find(
        (r) => r.staffUid === firebaseUser.uid && r.status === 'checked_in'
      ) || null
    );
  }, [records, firebaseUser]);

  const todayDate = getLocalShiftDate(new Date(nowMs));

  const stats = useMemo(() => {
    const onDutyNow = records.filter((r) => r.status === 'checked_in').length;
    const todayRecords = records.filter((r) => r.shiftDate === todayDate);
    const completedToday = todayRecords.filter((r) => r.status === 'checked_out').length;
    const totalMinutesToday = todayRecords.reduce((sum, r) => {
      const mins = calculateDurationMinutes(r.checkInAt, r.checkOutAt, nowMs);
      return sum + (mins ?? 0);
    }, 0);
    return {
      onDutyNow,
      shiftsToday: todayRecords.length,
      completedToday,
      totalMinutesToday,
    };
  }, [records, todayDate, nowMs]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((item) => {
      if (dateFilter && item.shiftDate !== dateFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.staffName.toLowerCase().includes(q) ||
        item.staffRole.toLowerCase().includes(q) ||
        item.checkInNote.toLowerCase().includes(q) ||
        item.checkOutNote.toLowerCase().includes(q) ||
        item.shiftDate.includes(q)
      );
    });
  }, [records, dateFilter, statusFilter, search]);

  const handleConnectGoogle = async () => {
    setActionError(null);
    setNotice(null);
    setConnectingGoogle(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      setNotice('Google session verified for Firestore attendance tracking.');
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setActionError(err?.message || 'Unable to verify Google session.');
      }
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !firebaseUser || !firebaseUser.emailVerified) return;

    if (!VALID_UID_REGEX.test(firebaseUser.uid)) {
      setActionError('Invalid user session identifier for attendance.');
      return;
    }

    if (activeOpenShift) {
      setActionError('You already have an active check-in shift. Please check out first.');
      return;
    }

    setActionError(null);
    setNotice(null);
    setSubmitting(true);

    const rawName =
      profile?.displayName?.trim() ||
      firebaseUser.displayName?.trim() ||
      firebaseUser.email?.split('@')[0] ||
      'InnoWear Staff';
    const sanitizedName = rawName.slice(0, 100);
    const sanitizedRole = sanitizeRole(profile?.role || (isOwner ? 'owner' : 'viewer'));
    const sanitizedShiftDate = getLocalShiftDate();
    const sanitizedNote = checkInNote.trim().slice(0, 240);

    try {
      await addDoc(collection(firestoreDb, 'staff_attendance'), {
        staffUid: firebaseUser.uid,
        staffName: sanitizedName,
        staffRole: sanitizedRole,
        shiftDate: sanitizedShiftDate,
        status: 'checked_in',
        checkInNote: sanitizedNote,
        checkOutNote: '',
        checkInAt: serverTimestamp(),
        checkOutAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCheckInNote('');
      setNotice(`Checked in at ${new Date().toLocaleTimeString()} and recorded in Firestore.`);
    } catch (err: any) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'staff_attendance');
      } catch (wrapped: any) {
        setActionError(wrapped?.message || 'Failed to record check-in.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async (targetRecord: StaffAttendanceRecord, customNote?: string) => {
    if (!isOnline || !firebaseUser || !firebaseUser.emailVerified) return;
    if (targetRecord.status === 'checked_out') return;

    setSavingId(targetRecord.id);
    setActionError(null);
    setNotice(null);

    const sanitizedOutNote = (customNote ?? checkOutNote).trim().slice(0, 240);

    try {
      await updateDoc(doc(firestoreDb, 'staff_attendance', targetRecord.id), {
        status: 'checked_out',
        checkOutAt: serverTimestamp(),
        checkOutNote: sanitizedOutNote,
        updatedAt: serverTimestamp(),
      });
      if (targetRecord.id === activeOpenShift?.id) {
        setCheckOutNote('');
      }
      setNotice(
        `${targetRecord.staffName} checked out at ${new Date().toLocaleTimeString()}.`
      );
    } catch (err: any) {
      try {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `staff_attendance/${targetRecord.id}`
        );
      } catch (wrapped: any) {
        setActionError(wrapped?.message || 'Failed to record check-out.');
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!isOnline || !canViewAllTeam) return;
    setDeletingId(id);
    setActionError(null);
    setNotice(null);
    try {
      await deleteDoc(doc(firestoreDb, 'staff_attendance', id));
      setConfirmDeleteId(null);
      setNotice('Attendance record removed from Firestore.');
    } catch (err: any) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `staff_attendance/${id}`);
      } catch (wrapped: any) {
        setActionError(wrapped?.message || 'Failed to delete attendance record.');
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Shift Date',
      'Staff Name',
      'Role',
      'Status',
      'Check-In Timestamp',
      'Check-Out Timestamp',
      'Duration',
      'Check-In Note',
      'Check-Out Note',
    ];

    const rows = filteredRecords.map((r) => {
      const durationMins = calculateDurationMinutes(r.checkInAt, r.checkOutAt, nowMs);
      return [
        { value: r.shiftDate },
        { value: r.staffName },
        { value: formatRoleLabel(r.staffRole) },
        { value: r.status === 'checked_in' ? 'Checked In' : 'Checked Out' },
        { value: toJsDate(r.checkInAt)?.toISOString() || '' },
        { value: toJsDate(r.checkOutAt)?.toISOString() || '' },
        { value: formatDuration(durationMins) },
        { value: r.checkInNote },
        { value: r.checkOutNote },
      ];
    });

    downloadCsv(`innowear-attendance-${dateFilter || 'all'}.csv`, headers, rows);
  };

  const liveClockLabel = new Date(nowMs).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const liveDateLabel = new Date(nowMs).toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  if (!firebaseUser || !firebaseUser.emailVerified) {
    return (
      <div className="border border-zinc-800 bg-[#111114] p-6 max-w-2xl space-y-4">
        <div className="flex items-center gap-2.5 text-[#D4AF37]">
          <ShieldCheck className="h-5 w-5" />
          <span className="text-xs font-medium">Firestore Session Verification</span>
        </div>
        <h2 className="font-display text-lg font-semibold text-zinc-50">
          Verify Google Session for Staff Attendance
        </h2>
        <p className="text-sm text-zinc-400">
          Attendance check-in and check-out timestamps are stored securely in Cloud Firestore.
          Verify your Google account to record your shift timestamps
          {isOwner ? ` (use ${CEO_EMAIL} to view all staff logs)` : ''}.
        </p>
        {actionError && (
          <div className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200">
            {actionError}
          </div>
        )}
        <button
          type="button"
          disabled={connectingGoogle || !isOnline}
          onClick={handleConnectGoogle}
          className="min-h-[42px] inline-flex items-center gap-2 bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
        >
          <ShieldCheck className="h-4 w-4" />
          {connectingGoogle ? 'Connecting Google...' : 'Verify Google Session for Attendance'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {isOwner && !isCeoFirebase && (
        <div className="border border-amber-500/40 bg-amber-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-amber-200">
            Signed into Firebase as <span className="font-medium">{firebaseUser.email}</span>.
            Showing your personal attendance only. Switch to{' '}
            <span className="font-medium">{CEO_EMAIL}</span> to review all staff logs.
          </p>
          <button
            type="button"
            disabled={connectingGoogle || !isOnline}
            onClick={handleConnectGoogle}
            className="border border-amber-400/50 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-amber-200 hover:border-[#D4AF37] cursor-pointer"
          >
            Switch Google Account
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
        >
          {actionError}
        </div>
      )}

      {notice && (
        <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {!isOnline && (
        <div className="border border-amber-500/40 bg-amber-950/20 px-4 py-3 text-xs text-amber-200">
          Reconnect to the internet to record or synchronize Firestore attendance timestamps.
        </div>
      )}

      {/* Clock & Check-In / Check-Out Action Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 border border-zinc-800 bg-[#111114] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4AF37]">
                <Clock className="h-4 w-4" />
                Live Shift Clock
              </span>
              <span
                className={`text-xs font-medium px-2.5 py-1 border ${
                  activeOpenShift
                    ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-400'
                }`}
              >
                {activeOpenShift ? 'Checked In' : 'Off Shift'}
              </span>
            </div>

            <p className="font-mono-tabular text-3xl sm:text-4xl font-semibold text-zinc-50 tracking-tight">
              {liveClockLabel}
            </p>
            <p className="mt-1 text-xs text-zinc-400">{liveDateLabel}</p>
          </div>

          <div className="mt-6 pt-4 border-t border-zinc-800/80 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Staff Account</span>
              <span className="font-medium text-zinc-100">
                {profile?.displayName || firebaseUser.displayName || firebaseUser.email}
              </span>
            </div>
            <div className="flex items-center justify-between text-zinc-400">
              <span>Department Role</span>
              <span className="font-medium text-[#D4AF37]">
                {formatRoleLabel(profile?.role || (isOwner ? 'owner' : 'viewer'))}
              </span>
            </div>
            {activeOpenShift && (
              <div className="flex items-center justify-between text-zinc-400">
                <span>Active Elapsed Time</span>
                <span className="font-mono-tabular font-semibold text-emerald-300">
                  {formatDuration(
                    calculateDurationMinutes(activeOpenShift.checkInAt, null, nowMs)
                  )}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 border border-zinc-800 bg-[#111114] p-6">
          {activeOpenShift ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-emerald-400 mb-1">
                    Active Shift Recorded
                  </p>
                  <h2 className="font-display text-lg font-semibold text-zinc-50">
                    Checked In Since {formatTimeOnly(activeOpenShift.checkInAt)}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    Shift Date: {activeOpenShift.shiftDate}
                    {activeOpenShift.checkInNote
                      ? ` · Note: "${activeOpenShift.checkInNote}"`
                      : ''}
                  </p>
                </div>
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-2">
                  Check-Out Handover Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  disabled={!isOnline || savingId === activeOpenShift.id}
                  value={checkOutNote}
                  onChange={(e) => setCheckOutNote(e.target.value)}
                  placeholder="e.g. Stock count balanced, register closed"
                  className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-zinc-500">
                  Server-verified timestamp will lock this shift record in Firestore.
                </p>
                <button
                  type="button"
                  disabled={!isOnline || savingId === activeOpenShift.id}
                  onClick={() => handleCheckOut(activeOpenShift)}
                  className="min-h-[44px] inline-flex items-center gap-2 bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  {savingId === activeOpenShift.id ? 'Checking Out...' : 'Check Out Now'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleCheckIn} className="space-y-4">
              <div>
                <p className="text-xs font-medium text-[#D4AF37] mb-1">
                  Start Your Shift
                </p>
                <h2 className="font-display text-lg font-semibold text-zinc-50">
                  Staff Clock-In
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Record your arrival timestamp in Firestore under{' '}
                  <span className="text-zinc-200">{todayDate}</span>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-2">
                  Shift Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  disabled={!isOnline || submitting}
                  value={checkInNote}
                  onChange={(e) => setCheckInNote(e.target.value)}
                  placeholder="e.g. Opening shift · Lusaka flagship floor"
                  className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-zinc-500">
                  Uses Firestore server timestamp for tamper-proof attendance logs.
                </p>
                <button
                  type="submit"
                  disabled={!isOnline || submitting}
                  className="min-h-[44px] inline-flex items-center gap-2 bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <LogIn className="h-4 w-4" />
                  {submitting ? 'Checking In...' : 'Check In Now'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Summary KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="border border-zinc-800 bg-[#111114] p-4">
          <p className="text-xs text-zinc-400">On Duty Now</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-emerald-400">
            {stats.onDutyNow}
          </p>
        </div>
        <div className="border border-zinc-800 bg-[#111114] p-4">
          <p className="text-xs text-zinc-400">Shifts Today</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-zinc-50">
            {stats.shiftsToday}
          </p>
        </div>
        <div className="border border-zinc-800 bg-[#111114] p-4">
          <p className="text-xs text-zinc-400">Completed Today</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-[#D4AF37]">
            {stats.completedToday}
          </p>
        </div>
        <div className="border border-zinc-800 bg-[#111114] p-4">
          <p className="text-xs text-zinc-400">Hours Logged Today</p>
          <p className="mt-1 font-mono-tabular text-2xl font-semibold text-zinc-50">
            {formatDuration(stats.totalMinutesToday)}
          </p>
        </div>
      </section>

      {/* Filters & Attendance Table */}
      <section className="border border-zinc-800 bg-[#111114]">
        <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#D4AF37]" />
            <h2 className="font-display text-base font-semibold text-zinc-100">
              {canViewAllTeam ? 'All Staff Attendance Log' : 'My Attendance History'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search staff or note..."
                className="min-h-[38px] border border-zinc-800 bg-[#09090B] pl-8 pr-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="relative flex items-center">
              <Calendar className="h-3.5 w-3.5 text-zinc-500 absolute left-2.5 pointer-events-none" />
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="min-h-[38px] border border-zinc-800 bg-[#09090B] pl-8 pr-2.5 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="min-h-[38px] border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-300 hover:border-[#D4AF37] cursor-pointer"
              >
                All Dates
              </button>
            )}

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'checked_in' | 'checked_out')
              }
              className="min-h-[38px] border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="checked_in">Checked In</option>
              <option value="checked_out">Checked Out</option>
            </select>

            {canViewAllTeam && (
              <button
                type="button"
                disabled={filteredRecords.length === 0}
                onClick={handleExportCsv}
                className="min-h-[38px] inline-flex items-center gap-1.5 border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Staff Member</th>
                <th className="px-4 py-3 font-medium">Shift Date</th>
                <th className="px-4 py-3 font-medium">Check In</th>
                <th className="px-4 py-3 font-medium">Check Out</th>
                <th className="px-4 py-3 font-medium">Duration</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Notes</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-zinc-500">
                    Loading Firestore attendance records...
                  </td>
                </tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-zinc-500">
                    No attendance records match the current filter.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((item) => {
                  const durationMins = calculateDurationMinutes(
                    item.checkInAt,
                    item.checkOutAt,
                    nowMs
                  );
                  const canCheckOutRow =
                    item.status === 'checked_in' &&
                    (item.staffUid === firebaseUser.uid || canViewAllTeam);

                  return (
                    <tr key={item.id} className="hover:bg-[#16161B]/60">
                      <td className="px-4 py-3">
                        <p className="text-sm font-medium text-zinc-100">{item.staffName}</p>
                        <p className="text-[11px] text-[#D4AF37]">
                          {formatRoleLabel(item.staffRole)}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-zinc-300 whitespace-nowrap">
                        {item.shiftDate}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-zinc-200 whitespace-nowrap">
                        {formatDateTime(item.checkInAt)}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-zinc-400 whitespace-nowrap">
                        {item.status === 'checked_out'
                          ? formatDateTime(item.checkOutAt)
                          : 'On shift'}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-zinc-200 whitespace-nowrap">
                        {formatDuration(durationMins)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border ${
                            item.status === 'checked_in'
                              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300'
                              : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                          }`}
                        >
                          {item.status === 'checked_in' ? 'Checked In' : 'Checked Out'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-zinc-400 max-w-xs">
                        {item.checkInNote && (
                          <p className="truncate" title={item.checkInNote}>
                            In: {item.checkInNote}
                          </p>
                        )}
                        {item.checkOutNote && (
                          <p className="truncate text-zinc-500" title={item.checkOutNote}>
                            Out: {item.checkOutNote}
                          </p>
                        )}
                        {!item.checkInNote && !item.checkOutNote && (
                          <span className="text-zinc-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {canCheckOutRow && (
                            <button
                              type="button"
                              disabled={!isOnline || savingId === item.id}
                              onClick={() =>
                                handleCheckOut(
                                  item,
                                  item.staffUid === firebaseUser.uid
                                    ? checkOutNote
                                    : 'Checked out by Admin'
                                )
                              }
                              className="border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-2.5 py-1 text-[11px] font-medium text-[#F3E5AB] hover:bg-[#D4AF37] hover:text-[#09090B] disabled:opacity-40 transition-colors cursor-pointer"
                            >
                              {savingId === item.id ? 'Saving...' : 'Check Out'}
                            </button>
                          )}

                          {canViewAllTeam && (
                            <>
                              {confirmDeleteId === item.id ? (
                                <span className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={!isOnline || deletingId === item.id}
                                    onClick={() => handleDelete(item.id)}
                                    className="border border-red-500/60 bg-red-950/50 px-2 py-1 text-[11px] font-medium text-red-200 hover:bg-red-900/60 cursor-pointer"
                                  >
                                    {deletingId === item.id ? 'Deleting...' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="border border-zinc-700 px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!isOnline}
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  aria-label={`Delete attendance record for ${item.staffName}`}
                                  className="p-1.5 text-zinc-500 hover:text-red-400 disabled:opacity-40 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
