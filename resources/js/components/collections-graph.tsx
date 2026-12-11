import { router } from '@inertiajs/react';
import { RotateCw } from 'lucide-react';
import { useState } from 'react';
import CashierController from '@/actions/App/Http/Controllers/CashierController';
import { Bars } from '@/components/collected-bars';
import { BOX, LINE_BUTTON, Tabs } from '@/components/new-look';
import { formatPeso, receiptCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PaymentTotals } from '@/types';

export type CollectionsPeriod = 'last_7_days' | 'last_30_days' | 'this_month';

export type CollectionsGraphData = {
    period: CollectionsPeriod;
    days: {
        date: string;
        /** "Dec 3". */
        label: string;
        count: number;
        total_centavos: number;
    }[];
    totals: PaymentTotals;
};

const periods: { value: CollectionsPeriod; label: string }[] = [
    { value: 'last_7_days', label: 'Last 7 Days' },
    { value: 'last_30_days', label: 'Last 30 Days' },
    { value: 'this_month', label: 'This Month' },
];

/**
 * The cashier Dashboard's Collections box (11 Dec 2026, the user's approved
 * picture): the money collected per day as navy bars, like the Collection
 * Report, the cash and GCash totals, and three periods. The amount of the
 * best day is shown, or of the day under the pointer. Void payments are not
 * counted.
 */
export default function CollectionsGraph({
    data: { period: chosen, days, totals },
    className,
}: {
    data: CollectionsGraphData;
    className?: string;
}) {
    const [loading, setLoading] = useState<CollectionsPeriod | null>(null);
    const [problem, setProblem] = useState<{
        message: string;
        period: CollectionsPeriod;
    } | null>(null);

    const choose = (period: CollectionsPeriod) => {
        const fail = (message: string) => {
            setProblem({ message, period });

            return false;
        };

        setProblem(null);
        setLoading(period);
        router.get(
            CashierController.index().url,
            period === 'this_month' ? {} : { collections: period },
            {
                only: ['collectionsGraph'],
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onHttpException: () =>
                    fail('Unable to load the graph. Try again.'),
                onNetworkError: () =>
                    fail(
                        'Unable to load the graph. Check the connection and try again.',
                    ),
                onFinish: () => setLoading(null),
            },
        );
    };

    const best = days.reduce((high, day) =>
        day.total_centavos > high.total_centavos ? day : high,
    );

    return (
        <section
            className={cn(
                BOX,
                'flex min-w-0 flex-col px-5.5 pt-3.5',
                className,
            )}
            data-test="collections-graph"
        >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <div>
                    <h2 className="text-base font-semibold">Collections</h2>
                    <p className="text-[13px] text-slate-500">
                        Cash{' '}
                        <b className="font-semibold text-slate-950">
                            {formatPeso(totals.cash_centavos)}
                        </b>
                        <span className="ml-3">GCash</span>{' '}
                        <b className="font-semibold text-slate-950">
                            {formatPeso(totals.gcash_centavos)}
                        </b>
                    </p>
                </div>
                <Tabs
                    label="Collections period"
                    options={periods}
                    value={chosen}
                    testId="collections"
                    busy={loading}
                    onChange={choose}
                />
            </div>

            {problem && (
                <div
                    role="alert"
                    className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700"
                >
                    {problem.message}
                    <button
                        type="button"
                        onClick={() => choose(problem.period)}
                        className={cn(LINE_BUTTON, 'h-8 px-3 text-[13px]')}
                    >
                        <RotateCw size={14} />
                        Try again
                    </button>
                </div>
            )}

            <div
                aria-busy={loading !== null}
                className={cn(
                    'relative flex flex-1 flex-col pb-2 transition-opacity',
                    loading !== null && 'opacity-50',
                )}
            >
                <Bars
                    noteOn={totals.count === 0 ? null : best.date}
                    className="mt-5 min-h-50 flex-1"
                    bars={days.map((day, index) => ({
                        key: day.date,
                        label: index === days.length - 1 ? 'Today' : day.label,
                        title: `${day.label}, ${day.date.slice(0, 4)}`,
                        detail:
                            day.count === 0
                                ? 'no payments'
                                : receiptCount(day.count),
                        centavos: day.total_centavos,
                    }))}
                />
                {totals.count === 0 && (
                    <p className="pointer-events-none absolute inset-x-0 top-[40%] text-center text-sm font-medium text-slate-500">
                        No payments for this period.
                    </p>
                )}
            </div>
        </section>
    );
}
