import { useInitials } from '@/hooks/use-initials';

/** The buyer's initials in a light circle (the cashier's pages). */
export default function BuyerCircle({ name }: { name: string }) {
    const getInitials = useInitials();

    return (
        <span className="flex size-8.5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-[#0b1f4d]">
            {getInitials(name)}
        </span>
    );
}
