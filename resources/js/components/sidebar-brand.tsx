/** The logo, PROWARE and the workspace; smaller and dark on the light menu. */
export default function SidebarBrand({
    subtitle,
    light = false,
}: {
    subtitle: string;
    light?: boolean;
}) {
    if (light) {
        return (
            <div className="flex items-center gap-2.5 px-2">
                <img
                    src="/images/sti-logo.png"
                    alt="STI College"
                    className="size-9 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 leading-tight">
                    <p className="text-[15px] font-semibold text-slate-950">
                        PROWARE
                    </p>
                    <p className="truncate text-xs text-slate-500">
                        {subtitle}
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="px-3">
            <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white shadow-sm">
                    <img
                        src="/images/sti-logo.png"
                        alt="STI College"
                        className="h-full w-full object-cover"
                    />
                </div>

                <div className="min-w-0">
                    <p className="text-2xl font-black tracking-tight text-white">
                        PROWARE
                    </p>
                    <p className="mt-0.5 truncate text-xs font-medium text-blue-100">
                        {subtitle}
                    </p>
                </div>
            </div>
        </div>
    );
}
