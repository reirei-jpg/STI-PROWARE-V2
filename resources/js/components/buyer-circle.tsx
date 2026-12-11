import { useInitials } from '@/hooks/use-initials';

/** The buyer's initials in a navy circle (the cashier's pages). */
export default function BuyerCircle({ name }: { name: string }) {
    const getInitials = useInitials();

    return (
        <span className="flex size-10.5 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-[#2f5bb7] to-[#0f2a63] text-sm font-black text-white">
            {getInitials(name)}
        </span>
    );
}
