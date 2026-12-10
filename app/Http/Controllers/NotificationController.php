<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * The in-app notifications (the bell in the top bar).
 */
class NotificationController extends Controller
{
    /**
     * Open a notification: mark it read and show what it is about: the
     * product's Stock History for a low-stock notice, the product on the
     * Products list for a sale notice, the order on the Orders page for a
     * new order, My Orders for the student's order notices, the item on the
     * storefront when a preorder arrived or the Specialist announced it, My Preorders when a preorder was
     * closed, the product on Preorders (Waiting for restock) for a new
     * preorder of a sold-out size, the password page for a sign-in notice
     * of your own account, the locked accounts to unlock (Maintenance, or
     * the School Admin's Dashboard), otherwise the purchase order with its
     * details window already open.
     */
    public function open(Request $request, string $notification): RedirectResponse
    {
        $notification = $request->user()->notifications()->findOrFail($notification);
        $notification->markAsRead();

        return match ($notification->data['kind'] ?? null) {
            'low_stock' => to_route('products.stock-history', ['product' => $notification->data['product_id']]),
            'sale_ending', 'sale_ended' => to_route('products.index', ['search' => $notification->data['product_name']]),
            'order_placed', 'order_cancelled_by_student' => to_route('orders.index', ['show' => 'all', 'search' => $notification->data['order_number']]),
            // The buyer's own order opens at once (11 Dec 2026), not the list.
            'order_ready', 'order_paid', 'order_released', 'order_cancelled', 'order_last_day' => isset($notification->data['order_id'])
                ? to_route('my-orders.slip', $notification->data['order_id'])
                : to_route('my-orders.index'),
            'ordering_paused' => to_route('my-orders.index'),
            'preorder_arrived', 'product_announced' => to_route('home', ['search' => $notification->data['product_name']]),
            // My Preorders showing only that item.
            'preorder_received', 'preorder_not_restocked', 'preorder_arrival_changed', 'preorder_held', 'preorder_hold_ended', 'preorder_not_paid' => to_route('my-preorders.index', ['search' => $notification->data['product_name']]),
            'preorder_paid', 'preorder_pay_by', 'preorder_ready' => to_route('my-preorders.slip', $notification->data['slip_id']),
            'preorder_placed' => to_route('preorders.index', ['stage' => 'sold_out', 'search' => $notification->data['product_name']]),
            // The cashier recorded or undid a payment: the slip, with Release when it is paid.
            'payment_recorded', 'payment_undone_staff' => to_route('orders.slip', ['code' => $notification->data['number']]),
            'payment_undone' => match (true) {
                isset($notification->data['slip_id']) => to_route('my-preorders.slip', $notification->data['slip_id']),
                isset($notification->data['order_id']) => to_route('my-orders.slip', $notification->data['order_id']),
                default => to_route('my-orders.index'),
            },
            'ordering_resumed' => to_route('home'),
            // Your own account: change the password if it was not you.
            'account_locked', 'phone_signed_in' => to_route('security.edit'),
            // Someone else's account to unlock: Maintenance for the Specialist, the Dashboard for the School Admin.
            'account_locked_staff' => $request->user()->isSchoolAdmin() ? to_route('dashboard') : to_route('maintenance.index', ['tab' => 'accounts', 'show' => 'locked']),
            default => to_route('purchase-orders.index', ['view' => $notification->data['purchase_order_id'] ?? null]),
        };
    }

    /**
     * Mark every notification of the signed-in user as read.
     */
    public function readAll(Request $request): RedirectResponse
    {
        $request->user()->unreadNotifications()->update(['read_at' => now()]);

        return back();
    }
}
