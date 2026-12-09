import { useEffect, useEffectEvent, useState } from 'react';
import { cn } from '@/lib/utils';

/** Days, hours, minutes and seconds left; null (and onEnd once) when the time is up. */
export function useCountdown(until: Date, onEnd: () => void): number[] | null {
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);

        return () => window.clearInterval(timer);
    }, []);

    const left = until.getTime() - now;
    const seconds = Math.max(0, Math.floor(left / 1000));
    // A moment after zero, so the server has ended it too.
    const ended = left < -1500;
    const tellEnded = useEffectEvent(onEnd);

    useEffect(() => {
        if (ended) {
            tellEnded();
        }
    }, [ended]);

    return ended
        ? null
        : [
              Math.floor(seconds / 86_400),
              Math.floor(seconds / 3600) % 24,
              Math.floor(seconds / 60) % 60,
              seconds % 60,
          ];
}

/**
 * A running countdown beside a store section's title, like an online shop's
 * flash sale: "Ends in 04 : 23 : 59 : 12" (days, hours, minutes, seconds).
 * When the time is up it calls onEnd once, and shows nothing.
 */
export default function StoreCountdown({
    label,
    until,
    boxClassName,
    onEnd,
}: {
    label: string;
    until: Date;
    boxClassName: string;
    onEnd: () => void;
}) {
    const left = useCountdown(until, onEnd);

    if (left === null) {
        return null;
    }

    const parts = left.map((value, index) => ({ value, unit: 'dhms'[index] }));

    return (
        <div
            role="timer"
            aria-label={`${label} ${parts[0].value} days and ${parts[1].value} hours`}
            className="flex items-center gap-2"
        >
            <span className="hidden text-sm font-semibold text-slate-500 sm:inline">
                {label}
            </span>
            <span aria-hidden="true" className="flex gap-1">
                {parts.map((part) => (
                    <span
                        key={part.unit}
                        className={cn(
                            'flex h-7 min-w-9 items-center justify-center rounded-md px-1.5 text-sm font-black tabular-nums',
                            boxClassName,
                        )}
                    >
                        {String(part.value).padStart(2, '0')}
                        <span className="ml-px text-[0.7rem] font-bold opacity-80">
                            {part.unit}
                        </span>
                    </span>
                ))}
            </span>
        </div>
    );
}
