<?php

namespace App\Http\Requests;

use App\Enums\StockCorrectionReason;
use App\Enums\StockMovementType;
use App\Models\StockMovement;
use App\Services\Stock\StockCorrections;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Edit on Products > Corrections: only the kind and the typed reason. The
 * pieces never change (later sales were already counted on them); a wrong
 * count is fixed with a new correction. A correction that added pieces can
 * only be a Recount or Other; old free-uniform corrections stay as they were.
 */
class UpdateStockCorrectionRequest extends FormRequest
{
    /**
     * Only corrections are edited here, never deliveries, sales or free uniforms.
     */
    protected function prepareForValidation(): void
    {
        abort_unless($this->correction()->type === StockMovementType::Correction, 404);
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'reason' => ['required', Rule::enum(StockCorrectionReason::class)->except([StockCorrectionReason::GivenFree])],
            'note' => ['required', 'string', 'min:5', 'max:200'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'reason.required' => 'Choose the kind of correction.',
            'reason.enum' => 'Choose one of the kinds of correction. Free uniforms are recorded on the Free Uniforms page.',
            'note.required' => 'Type the reason for the correction.',
            'note.min' => 'Write at least 5 characters.',
            'note.max' => 'The reason can have at most 200 characters.',
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $correction = $this->correction();

                if ($correction->reason === StockCorrectionReason::GivenFree) {
                    $validator->errors()->add('reason', 'This free uniform correction is kept as it was. Free uniforms are recorded on the Free Uniforms page.');

                    return;
                }

                if ($validator->errors()->has('reason')) {
                    return;
                }

                if (! in_array($this->reason(), StockCorrections::kindsFor($correction), true)) {
                    $validator->errors()->add('reason', 'Pieces were added in this correction, so its kind can only be Recount or Other.');
                }
            },
        ];
    }

    public function correction(): StockMovement
    {
        /** @var StockMovement $correction */
        $correction = $this->route('correction');

        return $correction;
    }

    public function reason(): StockCorrectionReason
    {
        return StockCorrectionReason::from((string) $this->input('reason'));
    }

    public function note(): string
    {
        return trim((string) $this->input('note'));
    }
}
