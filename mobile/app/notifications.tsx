import { router, useFocusEffect } from 'expo-router';
import { ArrowLeft, Bell, CheckCheck } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    FlatList,
    Pressable,
    RefreshControl,
    Text,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import LoadError from '@/components/LoadError';
import LoadingState from '@/components/LoadingState';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDateTime, formatPeso, formatUnits } from '@/lib/format';
import { noticeTarget } from '@/lib/notice-target';
import { heldPriceText } from '@/lib/preorder-price';
import { useNotifications } from '@/lib/notifications';
import type { StudentNotification, StudentNotificationData } from '@/lib/types';
import { usePagedList } from '@/lib/use-paged-list';

/**
 * What a notice says, in the website bell's words and V1's colors: green
 * good news (ready), red cancelled or urgent, amber waiting (preorder, low
 * stock), blue in progress (new order, delivery).
 */
function describe(data: StudentNotificationData): {
    title: string;
    body: string;
    titleClass: string;
    stripe: string;
} {
    switch (data.kind) {
        case 'order_ready':
            return {
                title: `Ready for pickup: ${data.items}`,
                body: `Pay ${formatPeso(data.total_centavos)} at the cashier, then show the receipt and the issuance slip at the PROWARE office${data.pick_up_by ? ` by ${formatDate(data.pick_up_by)}` : ''}.`,
                titleClass: 'text-emerald-700',
                stripe: '#10b981',
            };
        case 'order_paid':
            return {
                title: `Payment received: ${data.items}`,
                body: `${formatPeso(data.total_centavos)} has been received${data.receipt_number ? ` (${data.or_number ? `OR# ${data.or_number}, ` : ''}Payment Receipt ${data.receipt_number})` : ''}. Present your issuance slip at the PROWARE office to claim your items.${data.short ? ` Not charged (sold out before your payment): ${data.short}.` : ''}`,
                titleClass: 'text-emerald-700',
                stripe: '#10b981',
            };
        case 'order_released':
            return {
                title: `Released to you: ${data.items}`,
                body: data.short
                    ? `Not charged (sold out before your payment): ${data.short}.`
                    : 'Thank you for your order.',
                titleClass: 'text-emerald-700',
                stripe: '#10b981',
            };
        case 'order_last_day':
            return {
                title: `Last day to get: ${data.items}`,
                body: `Pay ${formatPeso(data.total_centavos)} at the cashier and show the receipt and the issuance slip at the PROWARE office today. After today it expires and the items go back on sale.`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'order_cancelled':
            return {
                title: `Cancelled: ${data.items}`,
                body: data.reason ?? 'Ask the PROWARE office.',
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'preorder_arrived':
            return {
                title: data.variant_label
                    ? `Back in stock: ${data.product_name} (${data.variant_label})`
                    : `Your preordered item is here: ${data.product_name}`,
                body: 'You can now add it to your cart and order it. It is not held for you, so order soon.',
                titleClass: 'text-amber-800',
                stripe: '#f59e0b',
            };
        case 'preorder_ready':
            return {
                title: `Ready to pick up: ${data.product_name}${data.variant_label ? ` (${data.variant_label})` : ''}`,
                body: `${formatUnits(data.pieces, 'Piece')} ${data.pieces === 1 ? 'is' : 'are'} ready. Show your preorder slip at the PROWARE office.`,
                titleClass: 'text-emerald-700',
                stripe: '#10b981',
            };
        case 'preorder_pay_by':
            return {
                title: `Pay for your preorder: ${data.product_name}`,
                body: `Pay ${formatPeso(data.amount_centavos)} at the cashier with your preorder slip from ${formatDate(data.pay_from)} to ${formatDate(data.pay_until)}. If not paid by then, it is dropped.`,
                titleClass: 'text-amber-800',
                stripe: '#f59e0b',
            };
        case 'preorder_not_paid':
            return {
                title: `Preorder dropped: ${data.product_name}`,
                body: `It was not paid by ${formatDate(data.closed_on)}, so it was dropped.`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'preorder_paid':
            return {
                title: `Preorder paid: ${data.product_name}`,
                body: data.receipt_number
                    ? `${formatPeso(data.paid_centavos ?? 0)} paid (${data.or_number ? `OR# ${data.or_number}, ` : ''}Payment Receipt ${data.receipt_number}). Keep your preorder slip and receipt as proof of payment.`
                    : `${formatPeso(data.paid_centavos ?? 0)} paid. Keep your preorder slip as proof of payment.`,
                titleClass: 'text-emerald-700',
                stripe: '#10b981',
            };
        case 'product_announced': {
            const price =
                data.price_from_centavos === null
                    ? ''
                    : data.price_from_centavos === data.price_to_centavos
                      ? ` at ${formatPeso(data.price_from_centavos)}`
                      : ` from ${formatPeso(data.price_from_centavos)}`;

            return {
                title: `New in the store: ${data.product_name}`,
                body: `It is in stock now${price}.${data.note ? ` ${data.note}` : ''}`,
                titleClass: 'text-blue-800',
                stripe: '#3b82f6',
            };
        }        case 'preorder_received': {
            const many = data.lines.length > 1 || (data.lines[0]?.quantity ?? 0) > 1;

            return {
                title: `Preorder received: ${data.product_name}`,
                body: `${data.lines
                    .map((line) =>
                        line.variant_label === null
                            ? formatUnits(line.quantity, 'Piece')
                            : `${line.quantity} × ${line.variant_label}`,
                    )
                    .join(', ')} ${many ? 'are' : 'is'} in My Preorders. You will be notified when ${many ? 'they are' : 'it is'}${data.sold_out ? ' back in stock.' : ' here.'}`,
                titleClass: 'text-amber-800',
                stripe: '#f59e0b',
            };
        }
        case 'preorder_held':
            return {
                title: `Your preorder has arrived: ${data.product_name}${data.variant_label ? ` (${data.variant_label})` : ''}`,
                body: `Held for you until ${formatDateTime(data.held_until)}. ${data.held === data.preordered ? `Order the ${formatUnits(data.held, 'Piece')}` : `Order the ${data.held} of your ${formatUnits(data.preordered, 'Piece')} that arrived`} in My Preorders before then.${heldPriceText(data.price_centavos, data.early_bird_pieces, data.early_bird_price_centavos)}`,
                titleClass: 'text-emerald-700',
                stripe: '#10b981',
            };
        case 'preorder_hold_ended':
            return {
                title: `Your hold has ended: ${data.product_name}${data.variant_label ? ` (${data.variant_label})` : ''}`,
                body:
                    `The ${formatUnits(data.held, 'Piece')} held for you were not ordered within 24 hours, so they went to the next buyer.` +
                    ((data.rest_closed ?? 0) > 0
                        ? ` The other ${formatUnits(data.rest_closed ?? 0, 'Piece')} of this preorder will not be held for you either.`
                        : ''),
                titleClass: 'text-slate-700',
                stripe: '#94a3b8',
            };
        case 'preorder_arrival_changed':
            return {
                title: `New expected arrival: ${data.product_name}`,
                body: `Your preorder is now expected to arrive ${data.expected_arrival}.${data.before ? ` It was expected ${data.before}.` : ''}`,
                titleClass: 'text-amber-800',
                stripe: '#f59e0b',
            };
        case 'preorder_not_restocked':
            return {
                title: `Not restocked: ${data.product_name}${data.variant_label ? ` (${data.variant_label})` : ''}`,
                body: `It will not be restocked, so your preorder has been closed.${data.reason ? ` Reason: ${data.reason}` : ''}`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'preorder_placed':
            return {
                title: `New preorder: ${data.product_name}${data.variant_label ? ` (${data.variant_label})` : ''}`,
                body: `${data.student_name} preordered ${formatUnits(data.quantity, 'Piece')}. It is out of stock. Order more in the eStore, or mark it as not restocked on the website's Preorders page.`,
                titleClass: 'text-amber-800',
                stripe: '#f59e0b',
            };
        case 'ordering_paused':
            return {
                title: `Ordering is paused until ${formatDate(data.paused_until)}`,
                body: `${data.expired_orders} of your orders expired without being picked up, so you cannot place orders until then. Ask the PROWARE office if this is a mistake.`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'order_cancelled_by_student':
            return {
                title: `Order ${data.order_number} was cancelled by the buyer`,
                body: `${data.student_name}: ${data.reason ?? 'No reason given.'} Its items are free to sell again.`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'ordering_resumed':
            return {
                title: 'You can order again',
                body: 'The PROWARE office lifted your ordering pause. You can place orders now.',
                titleClass: 'text-emerald-700',
                stripe: '#10b981',
            };
        case 'account_locked':
            return {
                title: 'Your account was locked',
                body: `5 wrong passwords were typed for your account, so it is locked until ${formatDateTime(data.locked_until)} and signed out everywhere. If this was not you, change your password.`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'phone_signed_in':
            return {
                title: 'New sign-in on a phone',
                body: `Your account was signed in on a phone on ${formatDateTime(data.signed_in_at)}. If this was not you, change your password.`,
                titleClass: 'text-blue-800',
                stripe: '#3b82f6',
            };
        // The Specialist's notices, in the bell's words.
        case 'account_locked_staff':
            return {
                title: `Account locked: ${data.name}`,
                body: `5 wrong passwords in a row. Locked until ${formatDateTime(data.locked_until)}.${data.locks_today >= 3 ? ` Locked ${data.locks_today} times today: someone may be guessing the password.` : ''} Tap to unlock it if they ask you.`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'order_placed':
            return {
                title: `New order ${data.order_number}`,
                body: `${data.student_name} · ${data.items_count} ${data.items_count === 1 ? 'item' : 'items'} · ${formatPeso(data.total_centavos)} to pay at the cashier. It can be released once the payment is recorded.`,
                titleClass: 'text-blue-800',
                stripe: '#3b82f6',
            };
        case 'payment_recorded':
            return {
                title: `Paid: ${data.number} · ${data.buyer_name}`,
                body: `${formatPeso(data.amount_centavos)} paid. ${data.order_id !== null ? 'Ready for release.' : 'The items are released once they arrive.'}`,
                titleClass: 'text-blue-800',
                stripe: '#3b82f6',
            };
        case 'payment_undone_staff':
            return {
                title: `Awaiting payment again: ${data.number} · ${data.buyer_name}`,
                body: 'Its payment was undone at the cashier. Release it only once it is paid.',
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'payment_undone':
            return {
                title: `Payment undone: ${data.items}`,
                body: `The cashier undid your ${formatPeso(data.amount_centavos)} payment${data.or_number ? ` (OR# ${data.or_number} is void)` : data.receipt_number ? ` (Payment Receipt ${data.receipt_number} is void)` : ''}: ${data.reason} ${data.order_id !== null ? 'Pay at the cashier again to claim your items.' : 'Pay at the cashier again with your preorder slip.'}`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'low_stock':
            return {
                // Notices sent before the Reorder Point (no suggested order) keep their words.
                title: `${data.stock_on_hand === 0 ? 'Out of stock' : data.suggested === undefined ? 'Low stock' : 'Reorder now'}: ${data.product_name}`,
                body:
                    data.suggested === undefined
                        ? `${formatUnits(data.stock_on_hand, 'Piece')} left · you are warned at ${formatUnits(data.alert_at, 'Piece')}. Order more in the eStore.`
                        : `${formatUnits(data.stock_on_hand, 'Piece')} left · Reorder Point ${formatUnits(data.alert_at, 'Piece')}.${data.suggested ? ` Suggested order: ${formatUnits(data.suggested, 'Piece')}.` : ''} Order more in the eStore.`,
                titleClass: data.stock_on_hand === 0 ? 'text-red-700' : 'text-amber-800',
                stripe: data.stock_on_hand === 0 ? '#f87171' : '#f59e0b',
            };
        case 'sale_ending':
            return {
                title: `Sale ending tomorrow: ${data.product_name}`,
                body: `Ends ${formatDateTime(data.ends_at)}. Extend it on the website, or let it go back to its normal price.`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'sale_ended':
            return {
                title: `Sale ended: ${data.product_name}`,
                body: `It is back to ${data.normal_price}.`,
                titleClass: 'text-slate-900',
                stripe: '#cbd5e1',
            };
        case 'purchase_order_reminder':
            return {
                title: `Reminder from the School Admin${data.order_number ? `: Order #${data.order_number}` : ''}`,
                body: `Not complete after ${data.late_days} days (ordered ${formatDate(data.date_ordered)}): ${data.quantity_remaining} of ${data.quantity_ordered} still to come. Why is it not delivered yet? Ask Head Office and record the delivery when it arrives. From ${data.reminded_by}.`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'purchase_order_uploaded':
            return {
                title: 'New purchase order uploaded',
                body: `${data.uploaded_by} uploaded ${data.order_number ? `Order #${data.order_number}, dated` : 'an order dated'} ${formatDate(data.date_ordered)} · ${formatPeso(data.total_amount_centavos ?? 0)} · ${data.items_count} ${data.items_count === 1 ? 'item' : 'items'}`,
                titleClass: 'text-slate-900',
                stripe: '#60a5fa',
            };
        case 'purchase_order_completed':
            return {
                title: `Order completed${data.order_number ? `: Order #${data.order_number}` : ''}`,
                body: `Everything arrived (${data.quantity_received.toLocaleString('en-PH')} as ordered on the eStore) · ordered ${formatDate(data.date_ordered)}${data.completed_at ? `, completed ${formatDateTime(data.completed_at)}` : ''} (${data.completed_after_days === 0 ? 'the same day' : `${data.completed_after_days} ${data.completed_after_days === 1 ? 'day' : 'days'}`}) · by ${data.recorded_by}`,
                titleClass: 'text-emerald-700',
                stripe: '#10b981',
            };
        case 'purchase_order_late':
            return {
                title: `Order late${data.order_number ? `: Order #${data.order_number}` : ''}`,
                body: `Not complete after ${data.late_days} days · ordered ${formatDate(data.date_ordered)} · ${data.quantity_received.toLocaleString('en-PH')} of ${data.quantity_ordered.toLocaleString('en-PH')} received (${data.percent_received}%)`,
                titleClass: 'text-red-700',
                stripe: '#f87171',
            };
        case 'purchase_order_closed_short':
            return {
                title: `Completed (some missing)${data.order_number ? `: Order #${data.order_number}` : ''}`,
                body: `${data.reason ? `"${data.reason}" · ` : ''}${data.percent_received}% received${data.closed_by ? ` · by ${data.closed_by}` : ''}`,
                titleClass: 'text-amber-800',
                stripe: '#f59e0b',
            };
        case 'delivery_recorded':
            return {
                title: `Delivery recorded${data.order_numbers.length > 0 ? `: Order ${data.order_numbers.map((number) => `#${number}`).join(', ')}` : ''}`,
                body: `${data.quantity_received.toLocaleString('en-PH')} received (as ordered on the eStore) · ${data.items_count} ${data.items_count === 1 ? 'item' : 'items'} · received ${formatDate(data.received_on)}${data.sales_invoice_number ? ` · SI # ${data.sales_invoice_number}` : ''}${data.delivery_receipt_number ? ` · DR # ${data.delivery_receipt_number}` : ''} · by ${data.recorded_by}`,
                titleClass: 'text-emerald-700',
                stripe: '#10b981',
            };
        default:
            return {
                title: 'Notice from the PROWARE office',
                body: '',
                titleClass: 'text-slate-800',
                stripe: '#cbd5e1',
            };
    }
}

/**
 * The signed-in student's or Specialist's notices, newest first, like the
 * website's bell. Tapping one marks it read and opens what it is about (an
 * order, an item, a product's stock) when the phone has a screen for it.
 */
export default function NotificationsScreen() {
    const insets = useSafeAreaInsets();
    const { request, user } = useAuth();
    const { unreadCount, setUnreadCount } = useNotifications();
    const notices = usePagedList<StudentNotification>('/notifications');
    const [refreshing, setRefreshing] = useState(false);
    const [markingAll, setMarkingAll] = useState(false);
    const { reload } = notices;

    useFocusEffect(
        useCallback(() => {
            void reload();
        }, [reload]),
    );

    const pullToRefresh = async (): Promise<void> => {
        setRefreshing(true);
        await reload();
        setRefreshing(false);
    };

    const open = (notice: StudentNotification): void => {
        if (!notice.read) {
            notices.replaceItem({ ...notice, read: true });
            request<{ unread_count: number }>(`/notifications/${notice.id}/read`, {
                method: 'POST',
            })
                .then((result) => setUnreadCount(result.unread_count))
                .catch(() => undefined);
        }

        // A locked buyer: unlock it here, after a check, when they ask.
        if (notice.data.kind === 'account_locked_staff') {
            askUnlock(notice.data.user_id, notice.data.name);

            return;
        }

        const target = noticeTarget(notice.data, user?.role);
        if (target) {
            router.push(target);
        }
    };

    const askUnlock = (userId: number, name: string): void => {
        Alert.alert(`Unlock ${name}'s account?`, `Check that you are talking to ${name} first. They can sign in right away.`, [
            { text: 'Keep locked', style: 'cancel' },
            {
                text: 'Unlock',
                onPress: async () => {
                    try {
                        const result = await request<{ unlocked: boolean; message: string }>(
                            `/${user?.role === 'school_admin' ? 'admin' : 'specialist'}/locked-accounts/${userId}/unlock`,
                            { method: 'POST' },
                        );

                        Alert.alert(result.unlocked ? 'Account unlocked' : 'Not locked', result.message);
                    } catch (caught) {
                        Alert.alert(
                            'Not unlocked',
                            caught instanceof ApiError ? caught.message : 'The account could not be unlocked. Try again.',
                        );
                    }
                },
            },
        ]);
    };

    const markAllRead = async (): Promise<void> => {
        setMarkingAll(true);

        try {
            await request('/notifications/read-all', { method: 'POST' });
            setUnreadCount(0);
            await reload();
        } catch {
            // Pulling down shows the real state.
        } finally {
            setMarkingAll(false);
        }
    };

    const header = (
        <View className="gap-3 pb-2">
            <Pressable
                onPress={() => router.back()}
                accessibilityRole="button"
                className="flex-row items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3 py-2"
            >
                <ArrowLeft size={17} color="#334155" />
                <Text className="font-sans-bold text-sm text-slate-700">Back</Text>
            </Pressable>

            <View className="flex-row items-center justify-between gap-3">
                <View className="flex-1">
                    <Text className="font-sans-bold text-2xl text-slate-900">
                        Notifications
                    </Text>
                    <Text className="font-sans text-sm text-slate-500">
                        {unreadCount > 0 ? `${unreadCount} unread` : 'All read'}
                    </Text>
                </View>
                {unreadCount > 0 && (
                    <Pressable
                        onPress={markAllRead}
                        disabled={markingAll}
                        accessibilityRole="button"
                        className={`flex-row items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 ${markingAll ? 'opacity-60' : ''}`}
                    >
                        <CheckCheck size={16} color="#1d4ed8" />
                        <Text className="font-sans-bold text-sm text-blue-700">
                            Mark all as read
                        </Text>
                    </Pressable>
                )}
            </View>

            {notices.error && (
                <LoadError message={notices.error} onRetry={notices.reload} className="" />
            )}
        </View>
    );

    return (
        <FlatList
            className="flex-1 bg-page"
            contentContainerStyle={{
                paddingTop: insets.top + 12,
                paddingBottom: insets.bottom + 32,
                paddingHorizontal: 16,
                gap: 10,
            }}
            data={notices.items ?? []}
            keyExtractor={(notice) => notice.id}
            ListHeaderComponent={header}
            renderItem={({ item }) => <NoticeRow notice={item} onOpen={open} />}
            onEndReached={notices.loadMore}
            onEndReachedThreshold={0.5}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pullToRefresh} />}
            ListFooterComponent={
                notices.loadingMore ? <ActivityIndicator color="#0D6EFD" className="py-4" /> : null
            }
            ListEmptyComponent={
                notices.error || notices.items === null ? (
                    notices.error ? null : <LoadingState />
                ) : (
                    <View className="items-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-12">
                        <Bell size={40} color="#cbd5e1" />
                        <Text className="mt-3 font-sans-bold text-lg text-slate-800">
                            No notifications yet
                        </Text>
                        <Text className="mt-1 text-center font-sans text-sm text-slate-500">
                            {user?.role === 'specialist'
                                ? 'You will be notified here when a new order comes in, a payment is recorded at the cashier, or stock runs low.'
                                : 'You will be notified here when your payment is received, your items are released, an order is cancelled, or a preordered item arrives.'}
                        </Text>
                    </View>
                )
            }
        />
    );
}

function NoticeRow({
    notice,
    onOpen,
}: {
    notice: StudentNotification;
    onOpen: (notice: StudentNotification) => void;
}) {
    const text = describe(notice.data);

    return (
        <Pressable
            onPress={() => onOpen(notice)}
            accessibilityRole="button"
            accessibilityLabel={`${notice.read ? '' : 'Unread. '}${text.title}`}
            style={{ borderLeftWidth: 5, borderLeftColor: text.stripe }}
            className={`flex-row gap-3 rounded-2xl border px-4 py-3 ${notice.read ? 'border-slate-200 bg-white' : 'border-blue-200 bg-blue-50'}`}
        >
            <View className="flex-1 gap-1">
                <Text className={`font-sans-bold text-sm ${text.titleClass}`}>{text.title}</Text>
                {text.body !== '' && (
                    <Text className="font-sans text-xs leading-5 text-slate-600">{text.body}</Text>
                )}
                <Text className="font-sans text-[11px] text-slate-400">
                    {formatDateTime(notice.created_at)}
                </Text>
            </View>
            {!notice.read && <View className="mt-1.5 h-2.5 w-2.5 rounded-full bg-brand" />}
        </Pressable>
    );
}
