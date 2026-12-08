import { router, usePage } from '@inertiajs/react';
import { Heart } from 'lucide-react';
import { useState } from 'react';
import WishlistController from '@/actions/App/Http/Controllers/WishlistController';
import { useSignInPrompt } from '@/components/sign-in-prompt';
import { isBuyer } from '@/lib/roles';
import { cn } from '@/lib/utils';
import type { StorefrontTileProduct } from '@/types';

/**
 * The heart on a product's photo (8 Dec 2026): one click saves it to the
 * wishlist (pink), another takes it out. The size is chosen later, at Add to
 * Cart. A signed-out visitor is asked to sign in; staff have no wishlist.
 */
export default function WishlistHeart({
    product,
    className,
}: {
    product: StorefrontTileProduct;
    className?: string;
}) {
    const { auth, wishlistedIds = [] } = usePage<{ wishlistedIds?: number[] }>()
        .props;
    const openSignIn = useSignInPrompt();
    const [saving, setSaving] = useState(false);
    const saved = wishlistedIds.includes(product.id);

    if (auth.user !== null && !isBuyer(auth.user)) {
        return null;
    }

    const toggle = () => {
        if (auth.user === null) {
            openSignIn();

            return;
        }

        setSaving(true);
        router.post(
            WishlistController.toggle(product.id).url,
            {},
            {
                only: ['wishlistedIds', 'wishlist_count'],
                preserveState: true,
                preserveScroll: true,
                onFinish: () => setSaving(false),
            },
        );
    };

    return (
        <button
            type="button"
            onClick={toggle}
            disabled={saving}
            aria-pressed={saved}
            aria-label={
                saved
                    ? `Remove ${product.name} from your wishlist`
                    : `Add ${product.name} to your wishlist`
            }
            title={saved ? 'Remove from wishlist' : 'Add to wishlist'}
            className={cn(
                'flex size-10 items-center justify-center rounded-full bg-white shadow-md transition hover:scale-110 disabled:opacity-60 motion-reduce:transition-none',
                saved ? 'text-pink-500' : 'text-slate-600 hover:text-pink-500',
                className,
            )}
        >
            <Heart size={19} fill={saved ? 'currentColor' : 'none'} />
        </button>
    );
}
