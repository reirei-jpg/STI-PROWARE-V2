type GroupableVariant = {
    label: string;
    choices?: { option: string; choice: string }[];
};

export type VariantGroup<T> = {
    /** e.g. "Grade 12 (Senior High)"; null when the variants are not grouped. */
    name: string | null;
    /** Each variant with its name inside the group, e.g. "S / Navy Blue". */
    items: { variant: T; label: string }[];
};

/** Options that are never a group: they are the choices inside one. */
const insideOptions = ['size', 'color', 'colour'];

/**
 * Stock In pop-ups (1 Dec 2026): a product with an option besides Size and
 * Color (e.g. Program) shows its variants grouped by it, in their order,
 * each named by the rest of its choices ("Grade 12 (Senior High)" > "S /
 * Navy Blue"). Others stay one plain list.
 */
export function groupVariants<T extends GroupableVariant>(
    variants: T[],
): VariantGroup<T>[] {
    const groupOption = (variants[0]?.choices ?? []).find(
        (choice) => !insideOptions.includes(choice.option.toLowerCase()),
    )?.option;

    if (groupOption === undefined || variants.length < 2) {
        return [
            {
                name: null,
                items: variants.map((variant) => ({
                    variant,
                    label: variant.label,
                })),
            },
        ];
    }

    const groups = new Map<string, VariantGroup<T>>();

    for (const variant of variants) {
        const choices = variant.choices ?? [];
        const name =
            choices.find((choice) => choice.option === groupOption)?.choice ??
            'Other';
        const rest = choices
            .filter((choice) => choice.option !== groupOption)
            .map((choice) => choice.choice)
            .join(' / ');

        if (!groups.has(name)) {
            groups.set(name, { name, items: [] });
        }

        groups.get(name)?.items.push({ variant, label: rest || name });
    }

    return [...groups.values()];
}
