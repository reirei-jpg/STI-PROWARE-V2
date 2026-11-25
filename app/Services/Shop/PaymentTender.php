<?php

namespace App\Services\Shop;

use App\Enums\PaymentMethod;

/**
 * How the buyer paid, as the cashier entered it: cash with the amount
 * received, or GCash with its 13-digit reference number. Checked against
 * the amount due when the payment is recorded (PaymentRecorder). With the
 * OR# of the official receipt the cashier wrote (25 Nov 2026).
 */
final readonly class PaymentTender
{
    public function __construct(
        public PaymentMethod $method,
        public ?int $receivedCentavos = null,
        public ?string $gcashReference = null,
        public ?string $orNumber = null,
    ) {}

    public static function cash(int $receivedCentavos, ?string $orNumber = null): self
    {
        return new self(PaymentMethod::Cash, receivedCentavos: $receivedCentavos, orNumber: $orNumber);
    }

    public static function gcash(string $reference, ?string $orNumber = null): self
    {
        return new self(PaymentMethod::GCash, gcashReference: $reference, orNumber: $orNumber);
    }
}
