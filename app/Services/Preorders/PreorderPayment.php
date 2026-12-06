<?php

namespace App\Services\Preorders;

use App\Actions\Preorders\ReleasePaidPreorder;
use App\Enums\PreorderStatus;
use App\Enums\UserRole;
use App\Models\Payment;
use App\Models\Preorder;
use App\Models\PreorderSlip;
use App\Models\User;
use App\Notifications\PaymentRecorded;
use App\Notifications\PreorderPaid;
use App\Services\Shop\IssuanceSlip;
use App\Services\Shop\PaymentRecorder;
use App\Services\Shop\PaymentTender;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\ValidationException;

/**
 * Paying for preorders: the buyer brings the preorder slip (PR-0001) to the
 * cashier, pays its amount, and the cashier records it (website or phone);
 * the Specialist is told. The slip then says PAID: it is the buyer's proof
 * of payment. A paid preorder can no longer be changed or cancelled, and
 * there is no refund. A payment recorded by mistake can be undone by the
 * cashier the same day, before the items arrive (UndoPreorderPayment).
 *
 * @phpstan-type SlipView array{kind: string, school: string, address_lines: list<string>, slip_id: int, number: string|null, date: string|null, student_name: string, student_id: string|null, section: string|null, is_staff: bool, product_id: int, product_name: string, items: list<array{quantity: int, item: string, unit_price_centavos: int, amount_centavos: int}>, total_centavos: int, status: string, status_label: string, closed_on: string|null, paid_on: string|null, received_by: string|null, or_number: string|null, qr_svg: string}
 */
final class PreorderPayment
{
    /**
     * The slip as the buyer and the Specialist see it, laid out like the
     * issuance slip. While unpaid it lists the preorders still waiting;
     * once paid, what was paid for.
     *
     * @return SlipView
     */
    public static function view(PreorderSlip $slip): array
    {
        $slip->loadMissing(['student', 'product', 'payer']);
        $preorders = $slip->counted()->with(['product', 'variant'])->get();
        $items = [];

        foreach ($preorders as $preorder) {
            foreach (self::lines($preorder) as $line) {
                $items[] = $line;
            }
        }

        return [
            'kind' => 'preorder',
            'school' => IssuanceSlip::SCHOOL,
            'address_lines' => IssuanceSlip::ADDRESS_LINES,
            'slip_id' => $slip->id,
            'number' => $slip->number,
            'date' => $slip->created_at?->toDateString(),
            'student_name' => $slip->student->name,
            'student_id' => $slip->student->idNumber(),
            'section' => null,
            'is_staff' => $slip->student->isEmployee(),
            'product_id' => $slip->product_id,
            'product_name' => $slip->product->name,
            'items' => $items,
            'total_centavos' => $slip->amountDue(),
            'status' => $status = self::status($slip, $preorders->isEmpty()),
            'status_label' => match ($status) {
                'released' => 'Released',
                'paid' => 'Paid',
                'not_paid' => 'Not paid in time',
                'closed' => 'Nothing to pay',
                default => 'Waiting for payment',
            },
            'closed_on' => $slip->product->preorders_close_on?->toDateString(),
            'paid_on' => $slip->paid_at?->toDateString(),
            'received_by' => $slip->payer?->name,
            // The OR# the cashier typed (none before 25 Nov 2026), to check before release.
            'or_number' => $slip->isPaid() ? PaymentRecorder::standing($slip)?->or_number : null,
            'qr_svg' => IssuanceSlip::qrSvg($slip->code),
        ];
    }

    /**
     * Where the slip stands. An unpaid slip with no preorder still waiting
     * has nothing to pay: its preorders were dropped because they were not
     * paid by the closing date (not_paid), or were all cancelled or turned
     * into an order (closed).
     */
    private static function status(PreorderSlip $slip, bool $nothingWaiting): string
    {
        if (self::released($slip)) {
            return 'released';
        }

        if ($slip->isPaid()) {
            return 'paid';
        }

        if (! $nothingWaiting) {
            return 'waiting_payment';
        }

        return $slip->preorders()->where('status', PreorderStatus::NotPaid)->exists() ? 'not_paid' : 'closed';
    }

    /**
     * A preorder slip found by its QR code or its number (PR-0007), for the
     * Specialist's Scan slip; null when there is none.
     *
     * @return array{slip: SlipView, can_mark_paid: bool, refusal: string|null, can_release: bool, release_refusal: string|null, ready: list<array{item: string, pieces: int}>}|null
     */
    public static function bySlip(string $code): ?array
    {
        $code = trim($code);

        if ($code === '') {
            return null;
        }

        $slip = PreorderSlip::query()->where('code', $code)->orWhere('number', strtoupper($code))->first();

        if ($slip === null) {
            return null;
        }

        $refusal = self::refusal($slip);
        $releaseRefusal = $slip->isPaid() ? ReleasePaidPreorder::refusal($slip) : null;

        return [
            'slip' => self::view($slip),
            'can_mark_paid' => $refusal === null,
            'refusal' => $refusal,
            // Paid: its pieces that arrived and are set aside, to release.
            'can_release' => $slip->isPaid() && $releaseRefusal === null,
            'release_refusal' => $releaseRefusal,
            'ready' => array_values($slip->preorders()->where('status', PreorderStatus::Held)->with(['product', 'variant'])->get()
                ->map(fn (Preorder $preorder): array => [
                    'item' => $preorder->product->name.($preorder->variant->choices === [] ? '' : " ({$preorder->variant->label()})"),
                    'pieces' => $preorder->quantity,
                ])->all()),
        ];
    }

    /**
     * Why the slip cannot be marked Paid; null when it can.
     */
    public static function refusal(PreorderSlip $slip): ?string
    {
        $slip->loadMissing(['product', 'payer']);

        if ($slip->isPaid()) {
            $paidOn = $slip->paid_at?->format('M j, Y, g:i A');

            return "Preorder slip {$slip->number} has already been paid (recorded ".($slip->payer ? "by {$slip->payer->name} " : '')."on {$paidOn}).";
        }

        if (! $slip->preorders()->where('status', PreorderStatus::Active)->exists() && $slip->preorders()->where('status', PreorderStatus::Arrived)->exists()) {
            return "{$slip->product->name} is back in stock, so preorder slip {$slip->number} is closed. The buyer may purchase it from the store.";
        }

        if (! $slip->preorders()->where('status', PreorderStatus::Active)->exists()) {
            return "Preorder slip {$slip->number} has no open preorders (cancelled or closed), so no payment is due.";
        }

        return null;
    }

    /**
     * Mark the slip Paid and issue its Payment Receipt: the amount is kept
     * as it is today, and the buyer and the Specialist are told.
     *
     * @throws ValidationException when it is already paid, has nothing to pay, the cash does not cover it, or the GCash reference was used
     */
    public static function markPaid(PreorderSlip $slip, User $by, PaymentTender $tender): Payment
    {
        $payment = DB::transaction(function () use ($slip, $by, $tender): Payment {
            $locked = PreorderSlip::query()->lockForUpdate()->findOrFail($slip->id);
            $refusal = self::refusal($locked);

            if ($refusal !== null) {
                throw ValidationException::withMessages(['slip' => $refusal]);
            }

            $payment = PaymentRecorder::record($locked, $locked->amountDue(), $tender, $by);

            $locked->forceFill([
                'paid_at' => $payment->paid_at,
                'paid_by' => $by->id,
                'paid_centavos' => $payment->amount_centavos,
            ])->save();

            $slip->setRawAttributes($locked->getAttributes(), true);

            return $payment;
        });

        $slip->loadMissing(['student', 'product']);
        $slip->student->notify(new PreorderPaid($slip, $payment));
        Notification::send(User::query()->where('role', UserRole::Specialist)->get(), new PaymentRecorded($slip));

        return $payment;
    }

    /**
     * "Preorder slip PR-0003: payment of ₱260.00 from Juan Dela Cruz has been recorded."
     */
    public static function paidMessage(PreorderSlip $slip): string
    {
        $slip->loadMissing('student');

        return "Preorder slip {$slip->number}: payment of ₱".number_format((int) $slip->paid_centavos / 100, 2)." from {$slip->student->name} has been recorded.";
    }

    /**
     * Paid, and every piece of it was given to the buyer.
     */
    public static function released(PreorderSlip $slip): bool
    {
        return $slip->isPaid()
            && $slip->preorders()->where('status', PreorderStatus::Ordered)->exists()
            && ! $slip->preorders()->whereIn('status', [PreorderStatus::Active, PreorderStatus::Held])->exists();
    }

    /**
     * Whether the preorder's slip is paid.
     */
    public static function isPaid(Preorder $preorder): bool
    {
        return PreorderSlip::query()->where('batch', $preorder->batch)->whereNotNull('paid_at')->exists();
    }

    /**
     * One preorder on the slip: its early-bird pieces and the rest on their
     * own lines when their prices differ.
     *
     * @return list<array{quantity: int, item: string, unit_price_centavos: int, amount_centavos: int}>
     */
    private static function lines(Preorder $preorder): array
    {
        $product = $preorder->product;
        $name = $product->name.($preorder->variant->choices === [] ? '' : " ({$preorder->variant->label()})");
        $total = PreorderSlip::amountOf($preorder);
        $earlyBird = $product->early_bird_price_centavos === null ? 0 : min($preorder->early_bird_pieces, $preorder->quantity);
        $rest = $preorder->quantity - $earlyBird;
        $lines = [];

        if ($earlyBird > 0) {
            $lines[] = ['quantity' => $earlyBird, 'item' => "{$name} · early bird", 'unit_price_centavos' => (int) $product->early_bird_price_centavos, 'amount_centavos' => $earlyBird * (int) $product->early_bird_price_centavos];
        }

        if ($rest > 0) {
            $restAmount = $total - $earlyBird * (int) $product->early_bird_price_centavos;
            $lines[] = ['quantity' => $rest, 'item' => $name, 'unit_price_centavos' => intdiv($restAmount, $rest), 'amount_centavos' => $restAmount];
        }

        return $lines;
    }
}
