import { useEffect, useEffectEvent, useState } from 'react';
import { cn } from '@/lib/utils';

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

    if (ended) {
        return null;
    }

    const parts = [
        { value: Math.floor(seconds / 86_400), unit: 'd' },
        { value: Math.floor(seconds / 3600) % 24, unit: 'h' },
        { value: Math.floor(seconds / 60) % 60, unit: 'm' },
        { value: seconds % 60, unit: 's' },
    ];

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
