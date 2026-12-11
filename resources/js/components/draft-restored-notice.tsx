import { History, X } from 'lucide-react';
import { LINE_BUTTON } from '@/components/new-look';
import { cn } from '@/lib/utils';

/**
 * Said at the top of a long form when what was typed before (and not yet
 * saved) was brought back, with a way to start over instead.
 */
export default function DraftRestoredNotice({
    onDiscard,
    onDismiss,
    newLook = false,
}: {
    onDiscard: () => void;
    onDismiss: () => void;
    newLook?: boolean;
}) {
    if (newLook) {
        return (
            <div
                role="status"
                className="flex flex-wrap items-center gap-2 rounded-xl bg-blue-50 px-3.5 py-2 text-sm text-[#16397f]"
            >
                <History size={16} className="shrink-0" />
                <p className="min-w-0 flex-1">
                    <b className="font-semibold">
                        Your unsaved changes were restored.
                    </b>{' '}
                    Review them, then save.
                </p>
                <button
                    type="button"
                    onClick={onDiscard}
                    className={cn(LINE_BUTTON, 'h-8 px-3 text-[13px]')}
                >
                    Discard changes
                </button>
                <button
                    type="button"
                    onClick={onDismiss}
                    aria-label="Close this note"
                    className="flex size-8 items-center justify-center rounded-lg transition hover:bg-blue-100"
                >
                    <X size={16} />
                </button>
            </div>
        );
    }

    return (
        <div
            role="status"
            className="flex flex-col gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 sm:flex-row sm:items-center"
        >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-600">
                <History size={20} />
            </span>
            <p className="min-w-0 flex-1 leading-6">
                <span className="block font-black">
                    Your unsaved changes were restored.
                </span>
                Review them, then save.
            </p>
            <div className="flex shrink-0 gap-2">
                <button
                    type="button"
                    onClick={onDiscard}
                    className="rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm font-black text-blue-700 shadow-sm transition hover:bg-blue-100"
                >
                    Discard changes
                </button>
                <button
                    type="button"
                    onClick={onDismiss}
                    aria-label="Close this note"
                    className="rounded-xl p-2 text-blue-500 transition hover:bg-blue-100 hover:text-blue-800"
                >
                    <X size={16} />
                </button>
            </div>
        </div>
    );
}
