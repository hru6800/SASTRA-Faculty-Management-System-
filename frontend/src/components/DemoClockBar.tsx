import { useState } from 'react';
import { Clock, RotateCcw } from 'lucide-react';
import type { DemoClockConfig } from '@sastra/shared';
import { apiRequest } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { Badge, Button, Input } from './ui/Primitives';

function getIsoDateForWeekdayOffset(baseDateStr: string, targetIsoDay: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const curDay = dt.getUTCDay() === 0 ? 7 : dt.getUTCDay();
  dt.setUTCDate(dt.getUTCDate() + (targetIsoDay - curDay));
  return dt.toISOString().slice(0, 10);
}

export function DemoClockBar({
  timezone,
  localNowDate,
  localNowTime,
  demoClock,
  onChanged,
}: {
  timezone: string;
  localNowDate: string;
  localNowTime: string;
  demoClock: DemoClockConfig;
  onChanged: () => Promise<void> | void;
}) {
  const { showToast } = useToast();
  const [customDate, setCustomDate] = useState(localNowDate);
  const [customTime, setCustomTime] = useState(localNowTime.slice(0, 5));
  const [busy, setBusy] = useState(false);

  const applyDemoClock = async (enabled: boolean, localDate?: string, localTime?: string) => {
    setBusy(true);
    try {
      await apiRequest('/timetable/demo-clock', {
        method: 'PUT',
        body: { enabled, localDate, localTime },
      });
      await onChanged();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update demo clock');
    } finally {
      setBusy(false);
    }
  };

  const applyPreset = (isoDay: number, hhmm: string) => {
    const reference = localNowDate >= '2026-07-20' && localNowDate <= '2026-12-20'
      ? localNowDate : '2026-12-07';
    const targetDate = getIsoDateForWeekdayOffset(reference, isoDay);
    setCustomDate(targetDate);
    setCustomTime(hhmm);
    void applyDemoClock(true, targetDate, hhmm);
  };

  return (
    <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Clock className="h-4 w-4 text-indigo-800 shrink-0" />
          <span className="font-semibold text-indigo-950">
            Institutional Clock ({timezone}):
          </span>
          <span className="font-mono font-bold text-indigo-900">
            {localNowDate} {localNowTime}
          </span>
          <Badge variant={demoClock.enabled ? 'warning' : 'navy'}>
            {demoClock.enabled ? 'DEMO CLOCK ACTIVE' : 'REAL TIME'}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => applyPreset(2, '14:20')}
          >
            Tue 14:20 (I-C Now)
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => applyPreset(2, '15:05')}
          >
            Tue 15:05 (Ended / Not Taken)
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => applyPreset(3, '15:30')}
          >
            Wed 15:30 (Mentor Meeting)
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => applyPreset(5, '11:30')}
          >
            Fri 11:30 (2h Lab)
          </Button>
          {demoClock.enabled && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => void applyDemoClock(false)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Real Time</span>
            </Button>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-indigo-200/70 pt-2">
        <span className="text-indigo-900 font-medium">Custom time ({timezone})</span>
        <Input
          type="date"
          aria-label="Demo clock date"
          value={customDate}
          onChange={(e) => setCustomDate(e.target.value)}
          className="h-7 w-36 text-xs"
        />
        <Input
          type="time"
          aria-label="Demo clock time"
          value={customTime}
          onChange={(e) => setCustomTime(e.target.value)}
          className="h-7 w-28 text-xs"
        />
        <Button
          size="sm"
          disabled={busy || !customDate || !customTime}
          onClick={() =>
            void applyDemoClock(true, customDate, customTime)
          }
        >
          Set Demo Clock
        </Button>
      </div>
    </div>
  );
}
