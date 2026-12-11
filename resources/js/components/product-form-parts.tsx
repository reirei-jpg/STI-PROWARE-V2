import {
    ChevronDown,
    CircleAlert,
    CircleHelp,
    Plus,
    Trash2,
    X,
} from 'lucide-react';
import { useState } from 'react';
import type { ComponentProps, KeyboardEvent, ReactNode } from 'react';
import { BOX, LINE_BUTTON, SOLID_BUTTON } from '@/components/new-look';
import RequiredLabel from '@/components/required-label';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { priceInput } from '@/lib/number-input';
import { presetChoices } from '@/lib/product-option-presets';
import { cn } from '@/lib/utils';
import type { ProductOptionInput } from '@/types';

/*
 * The parts of Add / Edit Product in the new look (11 Dec 2026, from the
 * approved pictures): its white boxes, boxes to type in, tick boxes and the
 * choices of an option.
 */

/** A red line under a box: what is wrong with it. */
export function Problem({ message }: { message?: string }) {
    return message ? (
        <span
            data-test="form-problem"
            className="mt-1.5 flex items-start gap-1.5 text-[13px] leading-4.75 font-normal text-red-700"
        >
            <CircleAlert size={15} className="mt-0.5 shrink-0" />
            <span>{message}</span>
        </span>
    ) : null;
}

/** A grey line under a box: what it is for. */
export function Note({
    red = false,
    children,
}: {
    red?: boolean;
    children: ReactNode;
}) {
    return (
        <span
            className={cn(
                'mt-1 block text-[13px] leading-4.5 font-normal',
                red ? 'text-red-700' : 'text-slate-500',
            )}
        >
            {children}
        </span>
    );
}

/** A longer explanation, shown when its small "?" is pointed at. */
export function HelpTip({
    about,
    children,
}: {
    /** What it explains, read out by screen readers. */
    about: string;
    children: ReactNode;
}) {
    return (
        <Tooltip>
            <TooltipTrigger
                type="button"
                aria-label={`About ${about}`}
                className="inline-flex rounded-full align-middle text-slate-400 transition outline-none hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-slate-400"
            >
                <CircleHelp size={15} />
            </TooltipTrigger>
            <TooltipContent
                collisionPadding={16}
                className="bg-slate-900 text-[13px] leading-5 font-normal text-white [&_svg]:bg-slate-900 [&_svg]:fill-slate-900"
            >
                {children}
            </TooltipContent>
        </Tooltip>
    );
}

/** One part of the form in a white box, with its name at the top. */
export function FormCard({
    id,
    title,
    description,
    right,
    children,
}: {
    /** To jump to it when something in it must be corrected. */
    id: string;
    title: ReactNode;
    description?: ReactNode;
    right?: ReactNode;
    children?: ReactNode;
}) {
    return (
        <section id={id} className={cn(BOX, 'scroll-mt-20 overflow-hidden')}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 pt-3.75">
                <div className="min-w-0">
                    <h2 className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-base font-semibold">
                        {title}
                    </h2>
                    {description && (
                        <p className="text-[13.5px] leading-5 text-slate-500">
                            {description}
                        </p>
                    )}
                </div>
                {right}
            </div>
            {children}
        </section>
    );
}

/** A box with its name above it, and a hint or what is wrong under it. */
export function Field({
    id,
    label,
    help,
    hint,
    error,
    required = false,
    children,
}: {
    /** The id of the box, so a click on its name goes to it. */
    id: string;
    label: string;
    help?: ReactNode;
    hint?: ReactNode;
    error?: string;
    /** Shows the red star: the box must be filled in. */
    required?: boolean;
    children: ReactNode;
}) {
    return (
        <div className="min-w-0">
            <span className="mb-1.5 flex items-center gap-1.5 text-sm leading-5 font-medium">
                <label htmlFor={id}>
                    <RequiredLabel starOnly required={required}>
                        {label}
                    </RequiredLabel>
                </label>
                {help}
            </span>
            {children}
            {error ? <Problem message={error} /> : hint && <Note>{hint}</Note>}
        </div>
    );
}

const boxClassName = (invalid: boolean, disabled = false) =>
    cn(
        'flex h-10 w-full items-center gap-2 rounded-[10px] border px-3 text-sm transition focus-within:ring-4',
        disabled
            ? 'cursor-not-allowed border-slate-200 bg-slate-50'
            : 'cursor-text bg-white',
        !disabled &&
            (invalid
                ? 'border-red-400 focus-within:border-red-400 focus-within:ring-red-100'
                : 'border-slate-200 focus-within:border-blue-400 focus-within:ring-blue-100 hover:border-slate-300'),
    );

/** A box to type in, with a word before or after what is typed (₱, pcs). */
export function InputBox({
    before,
    after,
    invalid = false,
    className,
    boxClass,
    disabled,
    ...input
}: Omit<ComponentProps<'input'>, 'aria-invalid'> & {
    before?: string;
    after?: string;
    /** Outlined in red: it must be corrected. */
    invalid?: boolean;
    boxClass?: string;
}) {
    return (
        <label
            className={cn(
                boxClassName(invalid && !disabled, disabled),
                boxClass,
            )}
        >
            {before && <span className="text-slate-500">{before}</span>}
            <input
                {...input}
                disabled={disabled}
                aria-invalid={invalid && !disabled}
                className={cn(
                    'w-full min-w-0 flex-1 bg-transparent font-medium text-slate-950 outline-none placeholder:font-normal placeholder:text-slate-400 disabled:cursor-not-allowed',
                    className,
                )}
            />
            {after && (
                <span className="text-[13px] text-slate-500">{after}</span>
            )}
        </label>
    );
}

/** A price in pesos, up to ₱100,000.00; endless numbers cannot be typed. */
export function PesoBox({
    value,
    onChange,
    disabled,
    ...input
}: Omit<ComponentProps<typeof InputBox>, 'onChange' | 'value'> & {
    value: string;
    onChange: (value: string) => void;
}) {
    return (
        <InputBox
            {...input}
            before="₱"
            inputMode="decimal"
            disabled={disabled}
            value={disabled ? '' : value}
            onChange={(event) => onChange(priceInput(event.target.value))}
        />
    );
}

/** A box to choose one from a list. */
export function SelectBox({
    invalid = false,
    chosen = true,
    boxClass,
    children,
    ...select
}: Omit<ComponentProps<'select'>, 'aria-invalid' | 'className'> & {
    invalid?: boolean;
    /** False while it only says what to choose: grey words. */
    chosen?: boolean;
    boxClass?: string;
}) {
    return (
        <span className={cn('relative block', boxClass)}>
            <select
                {...select}
                aria-invalid={invalid}
                className={cn(
                    'h-10 w-full cursor-pointer appearance-none truncate rounded-[10px] border bg-white pr-9 pl-3 text-sm font-medium transition outline-none focus:ring-4',
                    chosen ? 'text-slate-950' : 'text-slate-500',
                    invalid
                        ? 'border-red-400 focus:border-red-400 focus:ring-red-100'
                        : 'border-slate-200 hover:border-slate-300 focus:border-blue-400 focus:ring-blue-100',
                )}
            >
                {children}
            </select>
            <ChevronDown
                size={16}
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-slate-500"
            />
        </span>
    );
}

/** A tick box with its words, outlined in dark once ticked. */
export function TickBox({
    checked,
    onChange,
    children,
}: {
    checked: boolean;
    onChange: (checked: boolean) => void;
    children: ReactNode;
}) {
    return (
        <label
            className={cn(
                'inline-flex h-9 cursor-pointer items-center gap-2 rounded-[9px] border bg-white px-2.5 text-sm font-medium whitespace-nowrap transition focus-within:ring-2 focus-within:ring-slate-400 focus-within:ring-offset-1 active:scale-[0.98]',
                checked
                    ? 'border-slate-900 hover:bg-slate-50'
                    : 'border-slate-200 hover:border-slate-300 hover:bg-slate-100',
            )}
        >
            <input
                type="checkbox"
                checked={checked}
                onChange={(event) => onChange(event.target.checked)}
                className="size-4 shrink-0 accent-slate-900 outline-none"
            />
            {children}
        </label>
    );
}

/** A small white button of the form; red for taking something away. */
export function SmallButton({
    red = false,
    className,
    children,
    ...button
}: ComponentProps<'button'> & { red?: boolean }) {
    return (
        <button
            type="button"
            {...button}
            className={cn(
                LINE_BUTTON,
                'h-9 px-3 text-sm disabled:pointer-events-none disabled:opacity-40',
                red &&
                    'text-red-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700',
                className,
            )}
        >
            {children}
        </button>
    );
}

/**
 * The choices of one option. Common options (Size, Program, Color, Capacity)
 * have ready-made choices to tick; anything else is typed in a box opened by
 * "Add Another Choice" (Enter, a comma or Add). Ticked choices keep the
 * ready-made order, typed ones follow.
 */
export function OptionChoices({
    option,
    nameError,
    choicesError,
    onChange,
    onRemove,
}: {
    option: ProductOptionInput;
    nameError?: string;
    choicesError?: string;
    onChange: (option: ProductOptionInput) => void;
    onRemove: () => void;
}) {
    const [draft, setDraft] = useState('');
    const [duplicate, setDuplicate] = useState<string | null>(null);
    // The typing box opens only after "Add Another Choice" is pressed.
    const [adding, setAdding] = useState(false);

    const preset = presetChoices(option.name);
    const sameChoice = (a: string, b: string) =>
        a.toLowerCase() === b.toLowerCase();
    const isTicked = (choice: string) =>
        option.choices.some((existing) => sameChoice(existing, choice));
    const typedChoices = preset
        ? option.choices.filter(
              (choice) => !preset.some((ready) => sameChoice(ready, choice)),
          )
        : option.choices;

    const setChoices = (choices: string[]) => {
        setDuplicate(null);
        onChange({ ...option, choices });
    };

    const toggle = (choice: string) => {
        if (!preset) {
            return;
        }

        const ticked = preset.filter((ready) =>
            sameChoice(ready, choice) ? !isTicked(ready) : isTicked(ready),
        );

        setChoices([...ticked, ...typedChoices]);
    };

    const addChoice = () => {
        const choice = draft.trim().replace(/,$/, '').trim();

        if (choice === '') {
            return;
        }

        if (option.choices.some((existing) => sameChoice(existing, choice))) {
            setDuplicate(`"${choice}" is already a choice.`);

            return;
        }

        if (preset?.some((ready) => sameChoice(ready, choice))) {
            setDraft('');
            toggle(choice);

            return;
        }

        setChoices([...option.choices, choice]);
        setDraft('');
    };

    const closeTyping = () => {
        setDraft('');
        setDuplicate(null);
        setAdding(false);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter' || event.key === ',') {
            event.preventDefault();
            addChoice();
        }

        if (event.key === 'Escape') {
            event.preventDefault();
            closeTyping();
        }
    };

    return (
        <div>
            {!preset && (
                <div className="mb-3.5 max-w-70">
                    <Field
                        id="option-name"
                        label="Option Name"
                        required={option.name.trim() === ''}
                        error={nameError}
                    >
                        <InputBox
                            id="option-name"
                            value={option.name}
                            onChange={(event) =>
                                onChange({
                                    ...option,
                                    name: event.target.value,
                                })
                            }
                            list="option-names"
                            maxLength={40}
                            placeholder="e.g. Design"
                            invalid={Boolean(nameError)}
                        />
                    </Field>
                </div>
            )}

            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.75">
                    {preset?.map((choice) => (
                        <TickBox
                            key={choice}
                            checked={isTicked(choice)}
                            onChange={() => toggle(choice)}
                        >
                            {choice}
                        </TickBox>
                    ))}
                    {typedChoices.map((choice) => (
                        <span
                            key={choice}
                            className="inline-flex h-9 items-center gap-1 rounded-[9px] border border-slate-900 bg-white pr-1 pl-2.5 text-sm font-medium"
                        >
                            {choice}
                            <button
                                type="button"
                                onClick={() =>
                                    setChoices(
                                        option.choices.filter(
                                            (current) => current !== choice,
                                        ),
                                    )
                                }
                                title={`Remove ${choice}`}
                                aria-label={`Remove ${choice}`}
                                className="flex size-7 items-center justify-center rounded-md text-slate-500 transition outline-none hover:bg-slate-100 hover:text-slate-950 focus-visible:ring-2 focus-visible:ring-slate-400"
                            >
                                <X size={14} />
                            </button>
                        </span>
                    ))}
                    {adding ? (
                        <span className="flex flex-wrap items-center gap-1.75">
                            <InputBox
                                value={draft}
                                onChange={(event) => {
                                    setDuplicate(null);
                                    setDraft(event.target.value);
                                }}
                                onKeyDown={onKeyDown}
                                maxLength={40}
                                autoFocus
                                placeholder="Type a choice"
                                aria-label={`Add a choice to ${option.name || 'this option'}`}
                                invalid={duplicate !== null}
                                boxClass="h-9 w-50"
                            />
                            <button
                                type="button"
                                onClick={addChoice}
                                disabled={draft.trim() === ''}
                                className={cn(
                                    SOLID_BUTTON,
                                    'h-9 px-3 text-sm disabled:pointer-events-none disabled:opacity-40',
                                )}
                            >
                                Add
                            </button>
                            <SmallButton onClick={closeTyping}>
                                Done
                            </SmallButton>
                        </span>
                    ) : (
                        <SmallButton
                            data-test="add-choice"
                            onClick={() => setAdding(true)}
                        >
                            <Plus size={16} />
                            {preset ? 'Add Another Choice' : 'Add Choice'}
                        </SmallButton>
                    )}
                </div>
                <SmallButton red data-test="remove-option" onClick={onRemove}>
                    <Trash2 size={15} />
                    Remove Option
                </SmallButton>
            </div>

            <Problem message={duplicate ?? choicesError} />
            {option.choices.length === 0 && !choicesError && (
                <p className="mt-2.5 text-[13.5px] leading-5 text-amber-700">
                    Choose at least one. Until then, this option is not saved
                    with the product.
                </p>
            )}
        </div>
    );
}
