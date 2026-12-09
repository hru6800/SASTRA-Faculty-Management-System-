import {
  AlertCircle,
  ArrowRightLeft,
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  Radio,
  Users,
  XCircle,
} from 'lucide-react';
import type { DerivedSessionStatus } from '@sastra/shared';

export function SessionStatusBadges({
  status,
  compact = false,
}: {
  status: DerivedSessionStatus;
  compact?: boolean;
}) {
  const renderAttendanceBadge = () => {
    switch (status.attendanceStatus) {
      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-600 px-2.5 py-0.5 text-xs font-semibold text-white shadow-xs">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{status.attendanceStatusLabel}</span>
          </span>
        );
      case 'NOT_TAKEN':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-600 px-2.5 py-0.5 text-xs font-semibold text-white shadow-xs">
            <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{status.attendanceStatusLabel}</span>
          </span>
        );
      case 'SUBMITTED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>{status.attendanceStatusLabel}</span>
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            <Ban className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <span>Cancelled</span>
          </span>
        );
      case 'RESCHEDULED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            <ArrowRightLeft className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <span>Rescheduled</span>
          </span>
        );
      case 'NOT_REQUIRED':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            <Users className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <span>No Attendance Required</span>
          </span>
        );
      case 'UPCOMING':
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
            <CalendarClock className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <span>Upcoming</span>
          </span>
        );
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {status.isCurrent && (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-700 px-2.5 py-0.5 text-xs font-bold tracking-wide text-white shadow-xs">
          <Radio className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>NOW · In Progress</span>
        </span>
      )}
      {!status.isCurrent && status.isNext && (
        <span className="inline-flex items-center gap-1 rounded-full border border-navy-300 bg-navy-100 px-2.5 py-0.5 text-xs font-semibold text-navy-900">
          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Next</span>
        </span>
      )}
      {!compact &&
        !status.isCurrent &&
        status.classStatus === 'COMPLETED' &&
        status.attendanceStatus !== 'CANCELLED' &&
        status.attendanceStatus !== 'RESCHEDULED' && (
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-600">
            <Clock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
            <span>Ended</span>
          </span>
        )}
      {renderAttendanceBadge()}
    </div>
  );
}
