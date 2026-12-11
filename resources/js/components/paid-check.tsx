/**
 * The green check of an online payment (11 Dec 2026, at the user's word): the
 * circle pops in, the thick white check draws itself and a ring spreads out
 * twice. It waits for the "Success" pop-up to close, so the cashier sees it.
 * The movement is in app.css (.paid-check); it is still for anyone who asked
 * for less motion.
 */
export default function PaidCheck() {
    return (
        <span
            data-test="paid-check"
            className="paid-check relative flex size-18 shrink-0 items-center justify-center"
        >
            <span className="paid-check-ring absolute inset-0 rounded-full bg-[#22c55e]/20" />
            <span className="paid-check-ring paid-check-ring-late absolute inset-0 rounded-full bg-[#22c55e]/20" />
            <span className="paid-check-circle relative flex size-14 items-center justify-center rounded-full bg-[#22c55e]">
                <svg viewBox="0 0 24 24" className="size-8" aria-hidden="true">
                    <path
                        d="M5 12.8 10 17.5 19 7.5"
                        pathLength={1}
                        fill="none"
                        stroke="#fff"
                        strokeWidth={3.4}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="paid-check-line"
                    />
                </svg>
            </span>
        </span>
    );
}
