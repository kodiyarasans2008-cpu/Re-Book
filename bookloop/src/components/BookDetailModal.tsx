import { useEffect, useState } from 'react';
import { Heart, ShoppingBag, Star, X, MapPin, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatINR } from '../lib/api';
import { BookImage } from './BookImage';

interface BookDetailModalProps {
  bookId: number | null;
  onClose: () => void;
  onRequireAuth: () => void;
  onCartUpdated?: () => void;
}

export function BookDetailModal({
  bookId,
  onClose,
  onRequireAuth,
  onCartUpdated,
}: BookDetailModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<{ book: any; images: Array<any>; reviews: Array<any> } | null>(null);
  const [activeImg, setActiveImg] = useState<string>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!bookId) {
      setData(null);
      return;
    }
    setLoading(true);
    apiFetch<{ book: any; images: Array<any>; reviews: Array<any> }>(`/api/books/${bookId}`)
      .then((res) => {
        setData(res);
        setActiveImg(res.images?.[0]?.image_url || '');
      })
      .catch((err) => {
        showToast((err as Error).message, 'error');
        onClose();
      })
      .finally(() => setLoading(false));
  }, [bookId, onClose, showToast]);

  if (!bookId) return null;

  const book = data?.book;
  const images = data?.images || [];
  const reviews = data?.reviews || [];
  const discountPct =
    book && book.original_price > book.selling_price
      ? Math.round(((book.original_price - book.selling_price) / book.original_price) * 100)
      : 0;

  const handleAddToCart = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (user.role !== 'buyer') {
      showToast('Sign in with a Buyer account to add books to your cart.', 'info');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/buyer/cart', {
        method: 'POST',
        body: JSON.stringify({ bookId: book.id }),
      });
      showToast(`"${book.title}" added to cart.`, 'success');
      onCartUpdated?.();
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveWishlist = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (user.role !== 'buyer') {
      showToast('Sign in with a Buyer account to save to your wishlist.', 'info');
      return;
    }
    try {
      await apiFetch(`/api/buyer/wishlist/${book.id}`, { method: 'POST' });
      showToast(`Saved "${book.title}" to wishlist.`, 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative w-full max-w-4xl bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden my-8">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close book details"
          className="absolute top-4 right-4 z-10 p-2 rounded-lg bg-white/90 border border-slate-200 text-slate-600 hover:text-slate-900"
        >
          <X className="w-4 h-4" />
        </button>

        {loading || !book ? (
          <div className="p-12 text-center text-sm text-slate-500">Loading book details...</div>
        ) : (
          <div className="grid md:grid-cols-12">
            {/* Gallery */}
            <div className="md:col-span-5 bg-[#F4F6F4] p-6 flex flex-col gap-4">
              <div className="aspect-[3/4] w-full rounded-lg overflow-hidden border border-slate-200 bg-white">
                <BookImage
                  src={activeImg || images[0]?.image_url}
                  alt={book.title}
                  title={book.title}
                  className="w-full h-full object-cover"
                />
              </div>
              {images.length > 1 && (
                <div className="grid grid-cols-4 gap-2">
                  {images.map((img) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setActiveImg(img.image_url)}
                      className={`aspect-[3/4] rounded-md overflow-hidden border transition-all ${
                        activeImg === img.image_url
                          ? 'border-emerald-800 ring-2 ring-emerald-800/30'
                          : 'border-slate-200 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <BookImage
                        src={img.image_url}
                        alt={book.title}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Contiguous Purchase Module */}
            <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>{book.category_name}</span>
                  <span aria-hidden="true">·</span>
                  <span>Condition: {book.condition}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      book.availability_status === 'available'
                        ? 'text-emerald-800 font-medium'
                        : 'text-amber-700 font-medium'
                    }
                  >
                    {book.availability_status === 'available'
                      ? 'In Stock (1 copy)'
                      : book.availability_status.toUpperCase()}
                  </span>
                </div>

                <h2 className="mt-2 text-2xl font-semibold text-slate-900 leading-snug">
                  {book.title}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  by <span className="font-medium text-slate-800">{book.author}</span>
                </p>

                <div className="mt-5 flex items-baseline gap-3">
                  <span className="text-3xl font-semibold font-mono tabular-nums text-emerald-900">
                    {formatINR(book.selling_price)}
                  </span>
                  {book.original_price > book.selling_price && (
                    <>
                      <span className="text-base font-mono tabular-nums text-slate-400 line-through">
                        {formatINR(book.original_price)}
                      </span>
                      <span className="text-sm font-medium text-emerald-800 tabular-nums">
                        Save {discountPct}%
                      </span>
                    </>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  + ₹30 ReBook doorstep delivery · Pay by Cash or GPay/UPI at delivery
                </p>

                <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2 border-y border-slate-100 py-4 text-xs">
                  <div>
                    <dt className="text-slate-500">Subject</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{book.subject}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Edition</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{book.edition || 'Standard'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">ISBN</dt>
                    <dd className="font-mono text-slate-900 mt-0.5">{book.isbn || 'Not specified'}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Seller Location</dt>
                    <dd className="font-medium text-slate-900 mt-0.5 inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-emerald-700" />
                      <span>{[book.seller_city, book.seller_state].filter(Boolean).join(', ') || 'Verified Local Seller'}</span>
                    </dd>
                  </div>
                </dl>

                <p className="mt-4 text-sm text-slate-700 leading-relaxed">
                  {book.description || 'Verified pre-loved copy ready for its next reader.'}
                </p>

                <div className="mt-4 flex items-center justify-between text-xs text-slate-600 bg-slate-50 rounded-lg px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <span>
                      Sold by <strong className="text-slate-900">{book.seller_name}</strong>
                    </span>
                  </div>
                  {book.seller_rating ? (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-800">
                      <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                      {book.seller_rating} ({book.seller_review_count})
                    </span>
                  ) : (
                    <span>New seller</span>
                  )}
                </div>
              </div>

              <div className="space-y-4 pt-2">
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={busy || book.availability_status !== 'available'}
                    onClick={handleAddToCart}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>
                      {book.availability_status === 'available' ? 'Add to Cart' : 'Unavailable'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveWishlist}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                  >
                    <Heart className="w-4 h-4" />
                    <span>Wishlist</span>
                  </button>
                </div>

                {reviews.length > 0 && (
                  <div className="pt-4 border-t border-slate-100">
                    <h3 className="text-xs font-semibold text-slate-900 mb-2">
                      Recent Seller Reviews
                    </h3>
                    <div className="space-y-2 max-h-28 overflow-y-auto">
                      {reviews.map((r) => (
                        <div key={r.id} className="text-xs text-slate-600">
                          <span className="font-medium text-slate-900">{r.buyer_name}</span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">{r.book_rating}/5 ★</span>
                          {r.comment && <p className="text-slate-600 mt-0.5">{r.comment}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
