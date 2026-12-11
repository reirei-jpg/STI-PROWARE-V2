/**
 * The green check of an online payment (11 Dec 2026, at the user's word): a
 * solid green circle with a soft ring and a thick white check, which pops in
 * and draws itself once. Still for anyone who asked for less motion.
 */
export default function PaidCheck() {
    return (
        <span className="flex size-18 shrink-0 animate-in items-center justify-center rounded-full bg-[#22c55e]/20 duration-300 zoom-in-50 fade-in motion-reduce:animate-none">
            <span className="flex size-14 items-center justify-center rounded-full bg-[#22c55e]">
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
