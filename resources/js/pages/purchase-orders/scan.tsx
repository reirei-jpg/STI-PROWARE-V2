import { Form, Head, Link, useHttp } from '@inertiajs/react';
import {
    ArrowLeft,
    CircleAlert,
    CircleCheck,
    CircleX,
    ClipboardList,
    ClipboardPaste,
    CloudUpload,
    FileScan,
    FileText,
    LoaderCircle,
    Pencil,
    Save,
    Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import PurchaseOrderController from '@/actions/App/Http/Controllers/PurchaseOrderController';
import PurchaseOrderScanController from '@/actions/App/Http/Controllers/PurchaseOrderScanController';
import DraftRestoredNotice from '@/components/draft-restored-notice';
import InputError from '@/components/input-error';
import {
    BOX,
    LINE_BUTTON,
    PageTop,
    SOLID_BUTTON,
    TAB_ROW,
    tabClassName,
} from '@/components/new-look';
import RequiredLabel from '@/components/required-label';
import { Checkbox } from '@/components/ui/checkbox';
import { useFormDraft } from '@/hooks/use-form-draft';
import { useUnsavedChanges } from '@/hooks/use-unsaved-changes';
import { formatDateOrdered, formatDateTime, formatPeso } from '@/lib/format';
import { counted, formatUnits } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { DuplicateUpload, ScannedPurchaseOrder } from '@/types';

/** The name the server gives to a pasted email (PendingPurchaseOrderScan). */
const PASTED_EMAIL = 'Pasted email';

const EXAMPLE =
    'Paste the whole email here, for example:\n\nOrder #       : 30722\nSchool        : STI COLLEGE ORMOC\nOrdered by    : Manilyn Bioc\nDate Ordered  : Sep 29, 2026 10:48 AM\n…';

/** Both ways to add an order, with what to do in each. */
const modes = [
    {
        value: 'paste',
        label: 'Paste email',
        icon: ClipboardPaste,
        hint: 'Open the order details email from the eStore, copy all of it and paste it here.',
    },
    {
        value: 'file',
        label: 'Upload file',
        icon: CloudUpload,
        hint: 'Choose a saved copy of the order details email.',
    },
] as const;

type Mode = (typeof modes)[number]['value'];

const MAIN_BUTTON = cn(
    SOLID_BUTTON,
    'h-9.5 px-4.5 text-sm disabled:pointer-events-none disabled:opacity-40',
);

/** An item of the scanned order still waiting to arrive on another order. */
type AlreadyWaiting = {
    item_code: string;
    description: string;
    order_number: string | null;
    remaining: number;
};

/**
 * Scan eStore PO (the new look, 11 Dec 2026, from the approved pictures):
 * one box to paste the order details email in, or to upload a saved copy.
 * Once scanned, what was read takes its place, to check and save; Edit the
 * email brings the box back with what was pasted.
 */
export default function ScanPurchaseOrder({
    scan,
    fileName,
    duplicate,
    alreadyWaiting = [],
}: {
    scan: ScannedPurchaseOrder | null;
    fileName: string | null;
    duplicate: DuplicateUpload | null;
    alreadyWaiting?: AlreadyWaiting[];
}) {
    const [mode, setMode] = useState<Mode>('paste');
    // The pasted email is kept until the order is saved or the scan
    // discarded, so an expired sign-in does not lose it.
    const [emailText, setEmailText] = useState('');
    const [chosenFile, setChosenFile] = useState<string | null>(null);
    // The box is open again over a scan, to correct the email or choose
    // another file; null when not, else the email as it was scanned.
    const [textBeforeEdit, setTextBeforeEdit] = useState<string | null>(null);
    const discardScan = useHttp({});
    const draft = useFormDraft('estore-scan', emailText, setEmailText, {
        announce: scan === null,
    });
    // Leaving with a pasted email or a scan not saved yet asks first; Leave
    // throws both away, so the page opens empty next time.
    const unsaved = useUnsavedChanges(
        scan !== null || emailText.trim() !== '' || chosenFile !== null,
        {
            newLook: true,
            discardDraft: () => {
                draft.discard();

                if (scan !== null) {
                    return discardScan.delete(
                        PurchaseOrderScanController.destroy.url(),
                    );
                }
            },
        },
    );

    const edit = () => {
        setMode(fileName === PASTED_EMAIL ? 'paste' : 'file');
        setTextBeforeEdit(emailText);
    };

    const cancelEdit = () => {
        setEmailText(textBeforeEdit ?? '');
        setChosenFile(null);
        setTextBeforeEdit(null);
    };

    return (
        <>
            <Head title="Scan eStore PO" />
            {unsaved.prompt}

            <div className="space-y-3.5">
                <PageTop title="Scan eStore PO">
                    <Link
                        href={PurchaseOrderController.index()}
                        className={cn(LINE_BUTTON, 'h-9 px-3.75 text-sm')}
                    >
                        <ArrowLeft size={16} />
                        Back to Purchase Orders
                    </Link>
                </PageTop>

                {scan === null || textBeforeEdit !== null ? (
                    <AddOrder
                        mode={mode}
                        onMode={setMode}
                        emailText={emailText}
                        onEmailText={setEmailText}
                        chosenFile={chosenFile}
                        onChooseFile={setChosenFile}
                        notice={
                            draft.restored && mode === 'paste' ? (
                                <DraftRestoredNotice
                                    newLook
                                    onDiscard={draft.discard}
                                    onDismiss={draft.dismiss}
                                />
                            ) : null
                        }
                        onScanned={() => {
                            setChosenFile(null);
                            setTextBeforeEdit(null);
                        }}
                        onCancel={scan === null ? null : cancelEdit}
                    />
                ) : (
                    <ScanResult
                        scan={scan}
                        fileName={fileName}
                        duplicate={duplicate}
                        alreadyWaiting={alreadyWaiting}
                        onEdit={edit}
                        onDiscarded={(page) => {
                            draft.clear(page);
                            setEmailText('');
                        }}
                        onSaved={draft.clear}
                    />
                )}
            </div>
        </>
    );
}

ScanPurchaseOrder.layout = { newLook: true };

/** The box to paste the email in, or to choose the order file, with Scan. */
function AddOrder({
    mode,
    onMode,
    emailText,
    onEmailText,
    chosenFile,
    onChooseFile,
    notice,
    onScanned,
    onCancel,
}: {
    mode: Mode;
    onMode: (mode: Mode) => void;
    emailText: string;
    onEmailText: (text: string) => void;
    /** The name of the file chosen, or null. */
    chosenFile: string | null;
    onChooseFile: (name: string | null) => void;
    /** Said above the email, e.g. that it was brought back. */
    notice: ReactNode;
    onScanned: () => void;
    /** Back to what was scanned before; null when there is none. */
    onCancel: (() => void) | null;
}) {
    const emailBox = useRef<HTMLTextAreaElement>(null);
    const scanAfterPaste = useRef(false);
    const pasting = mode === 'paste';
    const nothingToScan = pasting
        ? emailText.trim() === ''
        : chosenFile === null;

    // A pasted email is scanned at once, so a problem in it shows right away.
    useEffect(() => {
        if (scanAfterPaste.current) {
            scanAfterPaste.current = false;

            if (emailText.trim() !== '') {
                emailBox.current?.form?.requestSubmit();
            }
        }
    }, [emailText]);

    return (
        <section className={cn(BOX, 'overflow-hidden')}>
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-b border-slate-200 px-4.5 py-3">
                <div
                    role="group"
                    aria-label="How to add the order"
                    className={TAB_ROW}
                >
                    {modes.map(({ value, label, icon: Icon }) => (
                        <button
                            key={value}
                            type="button"
                            data-test={`mode-${value}`}
                            aria-pressed={mode === value}
                            onClick={() => {
                                if (mode !== value) {
                                    onChooseFile(null);
                                    onMode(value);
                                }
                            }}
                            className={tabClassName(mode === value)}
                        >
                            <Icon size={15} />
                            {label}
                        </button>
                    ))}
                </div>
                <p className="text-sm text-slate-500">
                    {modes.find(({ value }) => value === mode)?.hint}
                </p>
            </div>

            <Form
                // Each way has its own box, and its own errors.
                key={mode}
                {...PurchaseOrderScanController.store.form()}
                onSuccess={onScanned}
            >
                {({ processing, errors, clearErrors }) => (
                    <>
                        <div
                            aria-busy={processing}
                            className="space-y-3 px-4.5 py-4"
                        >
                            {notice}
                            {pasting ? (
                                <div>
                                    <label
                                        htmlFor="email_text"
                                        className="mb-2 block text-sm font-medium"
                                    >
                                        <RequiredLabel
                                            starOnly
                                            required={nothingToScan}
                                        >
                                            Order details email
                                        </RequiredLabel>
                                    </label>
                                    <textarea
                                        ref={emailBox}
                                        id="email_text"
                                        name="email_text"
                                        value={emailText}
                                        readOnly={processing}
                                        onChange={(event) =>
                                            onEmailText(event.target.value)
                                        }
                                        onPaste={() => {
                                            scanAfterPaste.current =
                                                !processing;
                                        }}
                                        placeholder={EXAMPLE}
                                        aria-invalid={
                                            errors.email_text !== undefined
                                        }
                                        className={cn(
                                            'block h-[max(15rem,calc(100vh-26rem))] w-full resize-y rounded-[14px] border px-4 py-3.5 font-mono text-sm leading-5.5 text-slate-950 transition outline-none placeholder:text-slate-400 focus:ring-4',
                                            errors.email_text
                                                ? 'border-red-300 bg-white focus:border-red-400 focus:ring-red-100'
                                                : 'border-[#dbe4f3] bg-[#f1f5fb] hover:border-slate-300 focus:border-[#16397f] focus:bg-white focus:ring-blue-100',
                                        )}
                                    />
                                </div>
                            ) : (
                                <div>
                                    <p className="mb-2 text-sm font-medium">
                                        <RequiredLabel
                                            starOnly
                                            required={nothingToScan}
                                        >
                                            Order file
                                        </RequiredLabel>
                                    </p>
                                    <ChooseFile
                                        chosenFile={chosenFile}
                                        refused={errors.document !== undefined}
                                        onChoose={(name) => {
                                            // The refusal was about the file before.
                                            clearErrors('document');
                                            onChooseFile(name);
                                        }}
                                    />
                                </div>
                            )}
                            <ScanError
                                message={
                                    pasting
                                        ? errors.email_text
                                        : errors.document
                                }
                            />
                        </div>

                        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4.5 py-3">
                            <p className="text-sm text-slate-500">
                                {!pasting
                                    ? 'Click Scan to read the file.'
                                    : nothingToScan
                                      ? 'It is scanned as soon as you paste it.'
                                      : 'After typing a change, click Scan.'}
                            </p>
                            <div className="ml-auto flex gap-2">
                                {onCancel && (
                                    <button
                                        type="button"
                                        data-test="cancel-edit"
                                        disabled={processing}
                                        onClick={onCancel}
                                        className={cn(
                                            LINE_BUTTON,
                                            'h-9.5 px-4 text-sm disabled:pointer-events-none disabled:opacity-40',
                                        )}
                                    >
                                        Cancel
                                    </button>
                                )}
                                <button
                                    type="submit"
                                    disabled={processing || nothingToScan}
                                    className={MAIN_BUTTON}
                                    data-test="scan-po-button"
                                >
                                    {processing ? (
                                        <LoaderCircle
                                            size={16}
                                            className="animate-spin"
                                        />
                                    ) : (
                                        <FileScan size={16} />
                                    )}
                                    {processing ? 'Scanning...' : 'Scan'}
                                </button>
                            </div>
                        </footer>
                    </>
                )}
            </Form>
        </section>
    );
}

/** The order file: clicked to choose one, or a file dropped on it. */
function ChooseFile({
    chosenFile,
    refused,
    onChoose,
}: {
    chosenFile: string | null;
    refused: boolean;
    onChoose: (name: string | null) => void;
}) {
    const Icon = chosenFile === null ? CloudUpload : FileText;

    return (
        <div
            className={cn(
                'group relative flex h-57.5 flex-col items-center justify-center gap-1 rounded-[14px] border-2 border-dashed px-6 text-center transition focus-within:border-[#16397f] focus-within:ring-4 focus-within:ring-blue-100 hover:border-slate-400 hover:bg-slate-100',
                refused
                    ? 'border-red-300 bg-white'
                    : 'border-slate-300 bg-slate-50',
            )}
        >
            <span className="mb-1.5 flex size-12 items-center justify-center rounded-full bg-slate-200">
                <Icon size={21} />
            </span>
            <p
                role="status"
                data-test="chosen-file"
                className="max-w-full text-base font-semibold break-words"
            >
                {chosenFile ?? 'No file chosen yet'}
            </p>
            <p className="text-sm text-slate-500">
                Word (.docx) or text file, up to 5 MB
            </p>
            <span
                aria-hidden="true"
                className={cn(
                    LINE_BUTTON,
                    'mt-2 h-9 px-3.75 text-sm group-hover:border-slate-300',
                )}
            >
                <CloudUpload size={16} />
                {chosenFile === null ? 'Choose a file' : 'Choose another file'}
            </span>
            {/* Covers the whole box, so a file can also be dropped on it. */}
            <input
                id="document"
                type="file"
                name="document"
                aria-label="Order file"
                title={
                    chosenFile === null
                        ? 'Choose a file'
                        : 'Choose another file'
                }
                onChange={(event) =>
                    onChoose(event.target.files?.[0]?.name ?? null)
                }
                className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
        </div>
    );
}

/** Why the email or file could not be scanned, in a red box under it. */
function ScanError({ message }: { message?: string }) {
    if (!message) {
        return null;
    }

    return (
        <div
            role="alert"
            data-test="scan-error"
            className="flex items-start gap-2.5 rounded-[14px] border border-red-200 bg-red-50 px-3.5 py-3 text-sm leading-5.25 text-red-700"
        >
            <CircleX size={18} className="mt-0.5 shrink-0" />
            <p className="min-w-0 break-words">{message}</p>
        </div>
    );
}

/** What PROWARE read: the order, what to check in it, its items, and Save. */
function ScanResult({
    scan,
    fileName,
    duplicate,
    alreadyWaiting,
    onEdit,
    onDiscarded,
    onSaved,
}: {
    scan: ScannedPurchaseOrder;
    fileName: string | null;
    duplicate: DuplicateUpload | null;
    alreadyWaiting: AlreadyWaiting[];
    onEdit: () => void;
    onDiscarded: (page: { component: string }) => void;
    onSaved: (page: { component: string }) => void;
}) {
    const pasted = fileName === PASTED_EMAIL;
    const mustFix = scan.warnings.filter((warning) => warning.blocking).length;
    const rowsWithWarnings = new Set(
        scan.warnings.map((warning) => warning.row),
    );

    return (
        <section className={cn(BOX, 'overflow-hidden')}>
            <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-slate-200 px-4.5 py-3">
                <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                        <ClipboardList size={21} />
                    </span>
                    <div className="min-w-0">
                        <h2 className="text-lg leading-6 font-semibold break-words">
                            {scan.order_number
                                ? `Order #${scan.order_number}`
                                : 'Order # not found'}
                        </h2>
                        <p className="text-sm break-words text-slate-500">
                            Read from{' '}
                            {pasted ? 'the pasted email' : (fileName ?? 'file')}
                            .{' '}
                            {duplicate
                                ? 'It is already in PROWARE.'
                                : 'Not saved yet.'}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        data-test="edit-scan"
                        onClick={onEdit}
                        className={cn(LINE_BUTTON, 'h-9 px-3.75 text-sm')}
                    >
                        {pasted ? (
                            <Pencil size={16} />
                        ) : (
                            <CloudUpload size={16} />
                        )}
                        {pasted ? 'Edit the email' : 'Choose another file'}
                    </button>
                    <Form
                        {...PurchaseOrderScanController.destroy.form()}
                        onSuccess={onDiscarded}
                    >
                        {({ processing }) => (
                            <button
                                type="submit"
                                data-test="discard-scan"
                                disabled={processing}
                                className={cn(
                                    LINE_BUTTON,
                                    'h-9 px-3.75 text-sm text-red-700 hover:border-red-200 hover:bg-red-50 disabled:pointer-events-none disabled:opacity-40',
                                )}
                            >
                                <Trash2 size={16} />
                                Discard this scan
                            </button>
                        )}
                    </Form>
                </div>
            </header>

            {/* Each detail draws its own line; the outer ones are hidden. */}
            <div className="overflow-hidden border-b border-slate-200">
                <dl className="-mt-px -ml-px flex flex-wrap">
                    <Detail label="School">{scan.school}</Detail>
                    <Detail label="Ordered By">{scan.ordered_by}</Detail>
                    <Detail label="Date Ordered">
                        {scan.date_ordered &&
                            formatDateOrdered(
                                scan.date_ordered,
                                scan.time_ordered,
                            )}
                    </Detail>
                    <Detail label="Category">{scan.category}</Detail>
                    <Detail label="Total Amount (Ordered)">
                        {scan.total_amount_centavos !== null &&
                            formatPeso(scan.total_amount_centavos)}
                    </Detail>
                </dl>
            </div>

            <div className="space-y-2.25 px-4.5 py-3">
                {duplicate && (
                    <Notice tone="red" title="Already uploaded">
                        Order #{scan.order_number} was uploaded on{' '}
                        {formatDateTime(duplicate.uploaded_at)} by{' '}
                        {duplicate.uploaded_by}, so it can't be saved again.
                    </Notice>
                )}
                {scan.warnings.length === 0 ? (
                    !duplicate && (
                        <Notice
                            tone="green"
                            title="Everything adds up."
                            oneLine
                        >
                            Every row was read, and the Amounts add up to the
                            Total Amount (Ordered).
                        </Notice>
                    )
                ) : (
                    <Notice
                        tone={mustFix > 0 ? 'red' : 'amber'}
                        title={`Check ${counted(scan.warnings.length, 'thing', 'things')}`}
                    >
                        <ul className="space-y-1">
                            {/* "Must fix" first, so why it cannot be saved is seen at once. */}
                            {[...scan.warnings]
                                .sort(
                                    (a, b) =>
                                        Number(b.blocking) - Number(a.blocking),
                                )
                                .map((warning, index) => (
                                    <li key={index}>
                                        {warning.blocking && (
                                            <span className="mr-1.75 inline-block rounded-full bg-red-600 px-2 text-xs leading-4.5 font-semibold text-white">
                                                Must fix
                                            </span>
                                        )}
                                        {warning.row !== null &&
                                            `Row ${warning.row}: `}
                                        {warning.message}
                                    </li>
                                ))}
                        </ul>
                    </Notice>
                )}
                {alreadyWaiting.length > 0 && (
                    <Notice
                        tone="amber"
                        title={
                            alreadyWaiting.length === 1
                                ? 'Already waiting on another order'
                                : 'Already waiting on other orders'
                        }
                    >
                        <ul className="space-y-1">
                            {alreadyWaiting.map((item) => (
                                <li
                                    key={`${item.item_code}-${item.order_number}`}
                                >
                                    <b className="font-semibold">
                                        {item.item_code}
                                    </b>{' '}
                                    {item.description} is already waiting on
                                    Order #{item.order_number ?? '—'} (
                                    {item.remaining.toLocaleString('en-PH')} not
                                    arrived yet).
                                </li>
                            ))}
                        </ul>
                        <p className="mt-1">
                            You can still save this order if you are ordering
                            more on purpose.
                        </p>
                    </Notice>
                )}
            </div>

            <div className="overflow-x-auto border-t border-slate-200">
                <table className="w-full min-w-200 text-sm tabular-nums">
                    <thead className="bg-slate-50">
                        <tr className="text-left text-[13px] text-slate-500 [&>th]:px-3.5 [&>th]:py-2.25 [&>th]:font-medium [&>th]:whitespace-nowrap [&>th:first-child]:pl-4.5 [&>th:last-child]:pr-4.5">
                            <th>#</th>
                            <th>Item Code</th>
                            <th>Description</th>
                            <th className="text-right">
                                Stock on Hand (School)
                            </th>
                            <th className="text-right">QTY Ordered</th>
                            <th className="text-right">Unit Price</th>
                            <th className="text-right">Amount</th>
                        </tr>
                    </thead>
                    <tbody>
                        {scan.items.map((item) => (
                            <tr
                                key={item.row_number}
                                data-test="scan-row"
                                className={cn(
                                    'border-t border-slate-200 [&>td]:px-3.5 [&>td]:py-2.25 [&>td:first-child]:pl-4.5 [&>td:last-child]:pr-4.5',
                                    rowsWithWarnings.has(item.row_number) &&
                                        'bg-amber-50',
                                )}
                            >
                                <td className="text-slate-500">
                                    {item.row_number}
                                </td>
                                <td className="font-semibold whitespace-nowrap">
                                    {item.item_code ?? '—'}
                                </td>
                                <td>{item.description || '—'}</td>
                                <td className="text-right">
                                    {item.stock_on_hand?.toLocaleString(
                                        'en-PH',
                                    ) ?? '—'}
                                </td>
                                <td className="text-right font-semibold">
                                    {item.quantity_ordered?.toLocaleString(
                                        'en-PH',
                                    ) ?? '—'}
                                </td>
                                <td className="text-right whitespace-nowrap">
                                    {formatPeso(item.unit_price_centavos)}
                                </td>
                                <td className="text-right font-semibold whitespace-nowrap">
                                    {formatPeso(item.amount_centavos)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {duplicate || mustFix > 0 ? (
                <ResultFooter
                    button={
                        <button
                            type="button"
                            disabled
                            className={MAIN_BUTTON}
                            data-test="save-po-button"
                        >
                            <Save size={16} />
                            Save Purchase Order
                        </button>
                    }
                >
                    {duplicate ? (
                        'This order is already in PROWARE, so there is nothing to save.'
                    ) : (
                        <>
                            This order can't be saved until the{' '}
                            {mustFix === 1 ? 'problem' : 'problems'} marked{' '}
                            <b className="font-semibold text-red-700">
                                Must fix
                            </b>{' '}
                            {mustFix === 1 ? 'is' : 'are'} solved.{' '}
                            {pasted
                                ? 'Click Edit the email, correct it, then click Scan.'
                                : 'Correct the file, then click Choose another file.'}
                        </>
                    )}
                </ResultFooter>
            ) : (
                <Form
                    {...PurchaseOrderController.store.form()}
                    onSuccess={onSaved}
                >
                    {({ processing, errors }) => (
                        <ResultFooter
                            button={
                                <button
                                    type="submit"
                                    disabled={processing}
                                    className={MAIN_BUTTON}
                                    data-test="save-po-button"
                                >
                                    {processing ? (
                                        <LoaderCircle
                                            size={16}
                                            className="animate-spin"
                                        />
                                    ) : (
                                        <Save size={16} />
                                    )}
                                    {processing
                                        ? 'Saving...'
                                        : 'Save Purchase Order'}
                                </button>
                            }
                        >
                            {scan.warnings.length > 0 ? (
                                <label
                                    htmlFor="warnings_checked"
                                    className="inline-flex cursor-pointer items-center gap-2.25 font-medium text-slate-950"
                                >
                                    <Checkbox
                                        id="warnings_checked"
                                        name="warnings_checked"
                                        aria-invalid={
                                            errors.warnings_checked !==
                                            undefined
                                        }
                                        className="size-4.5 rounded-[5px] border-slate-400 data-[state=checked]:border-slate-900 data-[state=checked]:bg-slate-900"
                                    />
                                    I checked the warnings above
                                </label>
                            ) : (
                                `${counted(scan.items.length, 'item', 'items')} · ${formatUnits(
                                    scan.items.reduce(
                                        (sum, item) =>
                                            sum + (item.quantity_ordered ?? 0),
                                        0,
                                    ),
                                    'Piece',
                                )} ordered`
                            )}
                            <InputError
                                role="alert"
                                className="mt-1"
                                message={errors.warnings_checked ?? errors.save}
                            />
                        </ResultFooter>
                    )}
                </Form>
            )}
        </section>
    );
}

/** The bottom of the result: a line on the left, Save on the right. */
function ResultFooter({
    button,
    children,
}: {
    button: ReactNode;
    children: ReactNode;
}) {
    return (
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4.5 py-3">
            <div
                data-test="save-note"
                className="min-w-0 flex-1 basis-64 text-sm text-slate-500"
            >
                {children}
            </div>
            {button}
        </footer>
    );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0 flex-auto basis-44 border-t border-l border-slate-200 px-4.5 py-2.5">
            <dt className="text-[13px] text-slate-500">{label}</dt>
            <dd className="text-[15px] font-semibold break-words">
                {children || '—'}
            </dd>
        </div>
    );
}

const notices = {
    green: {
        look: 'border-green-200 bg-green-50 text-green-800',
        icon: CircleCheck,
    },
    amber: {
        look: 'border-amber-200 bg-amber-50 text-amber-900',
        icon: CircleAlert,
    },
    red: { look: 'border-red-200 bg-red-50 text-red-800', icon: CircleX },
};

function Notice({
    tone,
    title,
    oneLine = false,
    children,
}: {
    tone: keyof typeof notices;
    title: string;
    /** The title and the text on the same line. */
    oneLine?: boolean;
    children: ReactNode;
}) {
    const { look, icon: Icon } = notices[tone];

    return (
        <div
            role="status"
            data-test={`notice-${tone}`}
            className={cn(
                'flex items-start gap-2.75 rounded-[14px] border px-3.5 py-2.5 text-sm leading-5.25',
                look,
            )}
        >
            <Icon size={18} className="mt-0.5 shrink-0" />
            <div className="min-w-0 break-words">
                <b className={cn('font-semibold', oneLine ? 'mr-1' : 'block')}>
                    {title}
                </b>
                {children}
            </div>
        </div>
    );
}
