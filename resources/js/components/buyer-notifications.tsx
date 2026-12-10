import { router } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    Ban,
    Banknote,
    Bell,
    CalendarClock,
    CheckCircle2,
    Clock,
    PackageCheck,
    PackageX,
    ShieldAlert,
    ShieldCheck,
    Sparkles,
    Truck,
} from 'lucide-react';
import { useState } from 'react';
import NotificationController from '@/actions/App/Http/Controllers/NotificationController';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { StaffNotification } from '@/types';

type Look = {
    /** "PAYMENT RECEIVED", in the kind's color. */
    kind: string;
    icon: LucideIcon;
    /** The icon box and the kind word (V1 colors). */
    tone: { box: string; word: string };
    title: string;
    text: string;
    /** Says what opening it shows (that order, that preorder, its slip); none for account notices. */
    button: string | null;
};

const GREEN = {
    box: 'bg-emerald-100 text-emerald-700',
    word: 'text-emerald-700',
};
const AMBER = { box: 'bg-amber-100 text-amber-700', word: 'text-amber-700' };
const INDIGO = {
    box: 'bg-indigo-100 text-indigo-700',
    word: 'text-indigo-700',
};
const RED = { box: 'bg-red-100 text-red-700', word: 'text-red-700' };
const BLUE = { box: 'bg-blue-100 text-blue-700', word: 'text-blue-700' };
const SLATE = { box: 'bg-slate-100 text-slate-600', word: 'text-slate-500' };

const sizeOf = (name: string, label: string | null | undefined) =>
    label ? `${name} (${label})` : name;

/** The buyer's notice in the bell (11 Dec 2026, the user's chosen design C). */
export function buyerLook(data: StaffNotification['data']): Look | null {
    switch (data.kind) {
        case 'order_paid':
            return {
                kind: 'PAYMENT RECEIVED',
                icon: Banknote,
                tone: GREEN,
                title: data.items,
                text: `${formatPeso(data.total_centavos)} paid. Claim it at the PROWARE office.${data.short ? ` Not charged (sold out before your payment): ${data.short}.` : ''}`,
                button: 'View Order',
            };
        case 'order_ready':
            return {
                kind: 'READY FOR PICKUP',
                icon: PackageCheck,
                tone: GREEN,
                title: data.items,
                text: `Pay ${formatPeso(data.total_centavos)} at the cashier, then claim it at the PROWARE office.`,
                button: 'View Order',
            };
        case 'order_released':
            return {
                kind: 'RELEASED TO YOU',
                icon: CheckCircle2,
                tone: INDIGO,
                title: data.items,
                text: data.short
                    ? `Not charged (sold out before your payment): ${data.short}.`
                    : 'Thank you for your order.',
                button: 'View Order',
            };
        case 'order_last_day':
            return {
                kind: 'LAST DAY',
                icon: Clock,
                tone: RED,
                title: data.items,
                text: `Pay ${formatPeso(data.total_centavos)} and claim it today, or the items go back on sale.`,
                button: 'View Order',
            };
        case 'order_cancelled':
            return {
                kind: 'ORDER CANCELLED',
                icon: Ban,
                tone: RED,
                title: data.items,
                text: data.reason ?? 'Ask the PROWARE office.',
                button: 'View Order',
            };
        case 'payment_undone':
            return {
                kind: 'PAYMENT UNDONE',
                icon: Banknote,
                tone: RED,
                title: data.items,
                text: `Your ${formatPeso(data.amount_centavos)} payment was undone: ${data.reason} Pay at the cashier again.`,
                button: data.order_id !== null ? 'View Order' : 'View Slip',
            };
        case 'preorder_received':
            return {
                kind: 'PREORDER RECEIVED',
                icon: Clock,
                tone: AMBER,
                title: `${data.product_name} · ${data.lines
                    .map((line) =>
                        line.variant_label === null
                            ? formatUnits(line.quantity, 'Piece')
                            : `${line.quantity} × ${line.variant_label}`,
                    )
                    .join(', ')}`,
                text: data.sold_out
                    ? 'You will be notified when it is back in stock.'
                    : 'You will be notified when it arrives.',
                button: 'View Preorder',
            };
        case 'preorder_pay_by':
            return {
                kind: 'PAY FOR YOUR PREORDER',
                icon: Banknote,
                tone: AMBER,
                title: data.product_name,
                text: `Pay ${formatPeso(data.amount_centavos)} from ${formatDateOrdered(data.pay_from)} to ${formatDateOrdered(data.pay_until)}, or it is dropped.`,
                button: 'View Slip',
            };
        case 'preorder_paid':
            return {
                kind: 'PREORDER PAID',
                icon: Banknote,
                tone: GREEN,
                title: data.product_name,
                text: `${formatPeso(data.paid_centavos ?? 0)} paid. Keep your preorder slip as proof of payment.`,
                button: 'View Slip',
            };
        case 'preorder_ready':
            return {
                kind: 'READY TO PICK UP',
                icon: PackageCheck,
                tone: GREEN,
                title: sizeOf(data.product_name, data.variant_label),
                text: `${formatUnits(data.pieces, 'Piece')} ${data.pieces === 1 ? 'is' : 'are'} ready. Show your preorder slip at the PROWARE office.`,
                button: 'View Slip',
            };
        case 'preorder_arrived':
            return {
                kind: data.variant_label ? 'BACK IN STOCK' : 'PREORDER ARRIVED',
                icon: PackageCheck,
                tone: GREEN,
                title: sizeOf(data.product_name, data.variant_label),
                text: 'Order it now. It is not held for you.',
                button: 'View Item',
            };
        case 'preorder_not_paid':
            return {
                kind: 'PREORDER DROPPED',
                icon: Ban,
                tone: RED,
                title: data.product_name,
                text: `It was not paid by ${formatDateOrdered(data.closed_on)}.`,
                button: 'View Preorder',
            };
        case 'preorder_not_restocked':
            return {
                kind: 'NOT RESTOCKED',
                icon: PackageX,
                tone: RED,
                title: sizeOf(data.product_name, data.variant_label),
                text: `Your preorder has been closed.${data.reason ? ` Reason: ${data.reason}` : ''}`,
                button: 'View Preorder',
            };
        case 'preorder_arrival_changed':
            return {
                kind: 'NEW ARRIVAL DATE',
                icon: Truck,
                tone: AMBER,
                title: data.product_name,
                text: `Now expected ${data.expected_arrival}.${data.before ? ` It was expected ${data.before}.` : ''}`,
                button: 'View Preorder',
            };
        case 'preorder_held':
            return {
                kind: 'PREORDER ARRIVED',
                icon: CalendarClock,
                tone: GREEN,
                title: sizeOf(data.product_name, data.variant_label),
                text: `Held for you until ${formatDateTime(data.held_until)}.`,
                button: 'View Preorder',
            };
        case 'preorder_hold_ended':
            return {
                kind: 'HOLD ENDED',
                icon: Clock,
                tone: SLATE,
                title: sizeOf(data.product_name, data.variant_label),
                text: 'It was not ordered in time, so it went to the next buyer.',
                button: 'View Preorder',
            };
        case 'product_announced':
            return {
                kind: 'NEW IN THE STORE',
                icon: Sparkles,
                tone: BLUE,
                title: data.product_name,
                text: `It is in stock now.${data.note ? ` ${data.note}` : ''}`,
                button: 'View Item',
            };
        case 'ordering_paused':
            return {
                kind: 'ORDERING PAUSED',
                icon: Ban,
                tone: RED,
                title: `Until ${formatDateOrdered(data.paused_until)}`,
                text: `${data.expired_orders} of your orders expired without being picked up.`,
                button: 'My Orders',
            };
        case 'ordering_resumed':
            return {
                kind: 'ORDERING',
                icon: CheckCircle2,
                tone: GREEN,
                title: 'You can order again',
                text: 'The PROWARE office lifted your ordering pause.',
                button: 'Shop Now',
            };
        case 'account_locked':
            return {
                kind: 'ACCOUNT',
                icon: ShieldAlert,
                tone: RED,
                title: 'Your account was locked',
                text: `Locked until ${formatDateTime(data.locked_until)}. If this was not you, change your password.`,
                button: null,
            };
        case 'phone_signed_in':
            return {
                kind: 'ACCOUNT',
                icon: ShieldCheck,
                tone: SLATE,
                title: 'New sign-in on a phone',
                text: `${formatDateTime(data.signed_in_at)}. If this was not you, change your password.`,
                button: null,
            };
        default:
            return null;
    }
}

/** "2 hours ago" today, "Nov 24" before. */
function timeOf(createdAt: string | null): string {
    if (createdAt === null) {
        return '';
    }

    const date = new Date(createdAt);
    const minutes = Math.round((Date.now() - date.getTime()) / 60_000);

    if (date.toDateString() !== new Date().toDateString()) {
        return formatDateOrdered(createdAt).replace(
            `, ${new Date().getFullYear()}`,
            '',
        );
    }

    return minutes < 1
        ? 'Just now'
        : minutes < 60
          ? `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`
          : `${Math.round(minutes / 60)} ${Math.round(minutes / 60) === 1 ? 'hour' : 'hours'} ago`;
}

/** Today, This week (the last 7 days) or Earlier. */
function groupOf(createdAt: string | null): string {
    if (createdAt === null) {
        return 'Earlier';
    }

    const date = new Date(createdAt);

    return date.toDateString() === new Date().toDateString()
        ? 'Today'
        : Date.now() - date.getTime() < 7 * 86_400_000
          ? 'This week'
          : 'Earlier';
}

/**
 * The bell's list for a buyer (11 Dec 2026, design C): All / Unread, the
 * notices grouped by Today, This week and Earlier, each with a colored icon,
 * what kind it is, the item, one line, the time and a button that says
 * where it goes. Opening one marks it read.
 */
export default function BuyerNotifications({
    unreadCount,
    recent,
    fallback,
}: {
    unreadCount: number;
    recent: StaffNotification[];
    fallback: (data: StaffNotification['data']) => React.ReactNode;
}) {
    const [tab, setTab] = useState<'all' | 'unread'>('all');
    const shown =
        tab === 'unread'
            ? recent.filter((notification) => !notification.read)
            : recent;
    const open = (id: string) =>
        router.post(NotificationController.open(id).url);

    return (
        <div className="flex max-h-[min(640px,calc(100vh-6rem))] flex-col">
            <div className="flex items-center px-4 pt-3.5 pb-2.5">
                <h3 className="text-[17px] font-black text-slate-900">
                    Notifications
                </h3>
                <button
                    type="button"
                    onClick={() =>
                        unreadCount === 0
                            ? undefined
                            : router.post(
                                  NotificationController.readAll().url,
                                  {},
                                  { preserveScroll: true },
                              )
                    }
                    disabled={unreadCount === 0}
                    title={
                        unreadCount === 0
                            ? 'Everything is read'
                            : 'Mark every notification as read'
                    }
                    className="ml-auto inline-flex h-8 items-center rounded-[9px] border-[1.5px] border-slate-300 bg-white px-3 text-[12.5px] font-black text-slate-800 transition hover:bg-slate-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    Mark all read
                </button>
            </div>

            <div className="flex gap-0.5 border-b border-[#eef2f7] px-2.5">
                {(['all', 'unread'] as const).map((each) => (
                    <button
                        key={each}
                        type="button"
                        onClick={() => setTab(each)}
                        aria-pressed={tab === each}
                        className={cn(
                            'flex h-10 items-center gap-1.5 border-b-3 px-2.5 text-[13.5px] font-extrabold transition',
                            tab === each
                                ? 'border-[#0D6EFD] text-[#0D4FB8]'
                                : 'border-transparent text-slate-600 hover:text-slate-900',
                        )}
                    >
                        {each === 'all' ? 'All' : 'Unread'}
                        {each === 'unread' && unreadCount > 0 && (
                            <span className="inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-black text-white">
                                {unreadCount > 99 ? '99+' : unreadCount}
                            </span>
                        )}
                    </button>
                ))}
            </div>

            {shown.length === 0 ? (
                <div className="px-6 py-10 text-center">
                    <Bell size={34} className="mx-auto text-slate-300" />
                    <p className="mt-3 text-sm font-semibold text-slate-600">
                        {tab === 'unread'
                            ? 'You are all caught up'
                            : 'No notifications yet'}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                        You will be notified here about your orders and
                        preorders.
                    </p>
                </div>
            ) : (
                <div className="min-h-0 overflow-y-auto">
                    {shown.map((notification, index) => {
                        const group = groupOf(notification.created_at);
                        const startsGroup =
                            index === 0 ||
                            groupOf(shown[index - 1].created_at) !== group;
                        const look = buyerLook(notification.data);
                        const Icon = look?.icon ?? Bell;

                        return (
                            <div key={notification.id}>
                                {startsGroup && (
                                    <p className="px-4 pt-2.5 pb-1 text-[11.5px] font-black tracking-wider text-slate-400 uppercase">
                                        {group}
                                    </p>
                                )}
                                <button
                                    type="button"
                                    onClick={() => open(notification.id)}
                                    data-test="buyer-notification"
                                    className={cn(
                                        'flex w-full gap-3 border-b border-[#f1f5f9] px-4 py-3 text-left transition hover:bg-slate-50',
                                        !notification.read &&
                                            'bg-[#f5f9ff] hover:bg-blue-50',
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'flex size-11 shrink-0 items-center justify-center rounded-xl',
                                            look?.tone.box ?? SLATE.box,
                                        )}
                                    >
                                        <Icon size={21} />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        {look ? (
                                            <>
                                                <span
                                                    className={cn(
                                                        'block text-[11.5px] font-black tracking-wide',
                                                        look.tone.word,
                                                    )}
                                                >
                                                    {look.kind}
                                                </span>
                                                <span className="mt-px block text-[13.5px] font-black text-slate-900">
                                                    {look.title}
                                                </span>
                                                <span className="mt-px block text-[12.5px] leading-snug text-slate-600">
                                                    {look.text}
                                                </span>
                                            </>
                                        ) : (
                                            fallback(notification.data)
                                        )}
                                        <span className="mt-1.5 flex items-center gap-2">
                                            <span className="text-[11.5px] font-bold text-slate-400">
                                                {timeOf(
                                                    notification.created_at,
                                                )}
                                            </span>
                                            {look?.button && (
                                                <span className="ml-auto inline-flex h-[30px] w-[116px] items-center justify-center rounded-[9px] border-[1.5px] border-slate-300 bg-white text-[12.5px] font-black text-slate-800">
                                                    {look.button}
                                                </span>
                                            )}
                                        </span>
                                    </span>
                                    <span
                                        className={cn(
                                            'mt-1.5 size-[9px] shrink-0 rounded-full',
                                            notification.read
                                                ? 'bg-transparent'
                                                : 'bg-[#0D6EFD]',
                                        )}
                                    />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
