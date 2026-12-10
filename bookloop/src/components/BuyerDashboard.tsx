import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Heart,
  Package,
  ShoppingBag,
  Trash2,
  User,
  Star,
  MapPin,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatINR } from '../lib/api';
import { BookImage } from './BookImage';
import { ConfirmModal } from './ConfirmModal';
import { MarketplaceView } from './MarketplaceView';
import { ProfileSettingsPanel } from './ProfileSettingsPanel';

type BuyerTab = 'browse' | 'wishlist' | 'cart' | 'orders' | 'profile';

interface BuyerDashboardProps {
  initialTab?: BuyerTab;
  onSelectBook: (bookId: number) => void;
  onCartCountChange?: (count: number) => void;
}

export function BuyerDashboard({
  initialTab = 'browse',
  onSelectBook,
  onCartCountChange,
}: BuyerDashboardProps) {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<BuyerTab>(initialTab);
  const [wishlist, setWishlist] = useState<Array<any>>([]);
  const [cartItems, setCartItems] = useState<Array<any>>([]);
  const [cartSummary, setCartSummary] = useState({
    itemCount: 0,
    availableCount: 0,
    subtotal: 0,
    deliveryCharge: 0,
    total: 0,
  });
  const [orders, setOrders] = useState<Array<any>>([]);
  const [loading, setLoading] = useState(false);

  // Checkout form
  const [recipientName, setRecipientName] = useState(user?.fullName || '');
  const [mobile, setMobile] = useState(user?.phone || '');
  const [deliveryAddress, setDeliveryAddress] = useState(profile?.default_address || '');
  const [city, setCity] = useState(profile?.city || '');
  const [district, setDistrict] = useState(profile?.district || '');
  const [stateVal, setStateVal] = useState(profile?.state || '');
  const [pincode, setPincode] = useState(profile?.pincode || '');
  const [pickupInstructions, setPickupInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'upi_on_delivery'>('cod');
  const [placingOrder, setPlacingOrder] = useState(false);

  // Cancel confirmation modal
  const [cancelOrderTarget, setCancelOrderTarget] = useState<any | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Review state
  const [reviewItem, setReviewItem] = useState<any | null>(null);
  const [bookRating, setBookRating] = useState(5);
  const [sellerRating, setSellerRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadBuyerData = useCallback(async () => {
    setLoading(true);
    try {
      const [wishRes, cartRes, ordRes] = await Promise.all([
        apiFetch<{ items: Array<any> }>('/api/buyer/wishlist'),
        apiFetch<{ items: Array<any>; summary: any }>('/api/buyer/cart'),
        apiFetch<{ orders: Array<any> }>('/api/buyer/orders'),
      ]);
      setWishlist(wishRes.items);
      setCartItems(cartRes.items);
      setCartSummary(cartRes.summary);
      onCartCountChange?.(cartRes.summary.itemCount || 0);
      setOrders(ordRes.orders);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [onCartCountChange, showToast]);

  useEffect(() => {
    loadBuyerData();
  }, [loadBuyerData]);

  useEffect(() => {
    if (user) setRecipientName((prev) => prev || user.fullName);
    if (user) setMobile((prev) => prev || user.phone);
    if (profile) {
      setDeliveryAddress((prev: string) => prev || profile.default_address || '');
      setCity((prev: string) => prev || profile.city || '');
      setDistrict((prev: string) => prev || profile.district || '');
      setStateVal((prev: string) => prev || profile.state || '');
      setPincode((prev: string) => prev || profile.pincode || '');
    }
  }, [user, profile]);

  const removeFromWishlist = async (bookId: number) => {
    await apiFetch(`/api/buyer/wishlist/${bookId}`, { method: 'DELETE' });
    showToast('Removed from wishlist.', 'info');
    loadBuyerData();
  };

  const moveWishlistToCart = async (bookId: number) => {
    try {
      await apiFetch('/api/buyer/cart', {
        method: 'POST',
        body: JSON.stringify({ bookId }),
      });
      showToast('Added to cart.', 'success');
      loadBuyerData();
      setTab('cart');
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const removeFromCart = async (bookId: number) => {
    await apiFetch(`/api/buyer/cart/${bookId}`, { method: 'DELETE' });
    showToast('Removed from cart.', 'info');
    loadBuyerData();
  };

  const handleCheckout = async (e: FormEvent) => {
    e.preventDefault();
    setPlacingOrder(true);
    try {
      const res = await apiFetch<{ orderNumber: string; totalAmount: number }>('/api/buyer/orders', {
        method: 'POST',
        body: JSON.stringify({
          recipientName,
          mobile,
          deliveryAddress,
          city,
          district,
          state: stateVal,
          pincode,
          pickupInstructions,
          paymentMethod,
        }),
      });
      showToast(
        `Order ${res.orderNumber} placed! Pay ${formatINR(res.totalAmount)} on delivery.`,
        'success'
      );
      await loadBuyerData();
      setTab('orders');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelOrderTarget) return;
    setCancelling(true);
    try {
      await apiFetch(`/api/buyer/orders/${cancelOrderTarget.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by buyer' }),
      });
      showToast(`Order ${cancelOrderTarget.order_number} cancelled.`, 'info');
      setCancelOrderTarget(null);
      loadBuyerData();
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setCancelling(false);
    }
  };

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewItem) return;
    setSubmittingReview(true);
    try {
      await apiFetch('/api/buyer/reviews', {
        method: 'POST',
        body: JSON.stringify({
          orderItemId: reviewItem.id,
          bookRating,
          sellerRating,
          comment: reviewComment,
        }),
      });
      showToast('Review submitted! Thank you for helping fellow readers.', 'success');
      setReviewItem(null);
      setReviewComment('');
      loadBuyerData();
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const hasUnavailableInCart = cartItems.some(
    (i) => i.approval_status !== 'approved' || i.availability_status !== 'available'
  );

  const navItems: Array<{ id: BuyerTab; label: string; icon: any; count?: number }> = [
    { id: 'browse', label: 'Browse Books', icon: BookOpen },
    { id: 'wishlist', label: 'Wishlist', icon: Heart, count: wishlist.length },
    { id: 'cart', label: 'Cart & Checkout', icon: ShoppingBag, count: cartItems.length },
    { id: 'orders', label: 'My Orders', icon: Package, count: orders.length },
    { id: 'profile', label: 'Profile & Alerts', icon: User },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        {/* Sidebar */}
        <aside className="lg:w-64 shrink-0">
          <div className="bg-white border border-slate-200 rounded-xl p-4 sticky top-24">
            <div className="pb-3 mb-3 border-b border-slate-100">
              <p className="text-xs font-medium text-slate-500">Buyer Workspace</p>
              <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">{user?.fullName}</p>
            </div>
            <nav className="flex lg:flex-col gap-1 overflow-x-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-emerald-800 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          active ? 'text-emerald-100' : 'text-slate-500'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Main Viewport */}
        <div className="flex-1 min-w-0">
          {tab === 'browse' && (
            <div className="-mx-4 sm:-mx-6 lg:mx-0">
              <MarketplaceView
                onSelectBook={onSelectBook}
                onRequireAuth={() => {}}
                onGoToSell={() => showToast('Register or sign in as a Seller to list books.', 'info')}
                onCartUpdated={loadBuyerData}
              />
            </div>
          )}

          {tab === 'wishlist' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-xl font-semibold text-slate-900">Saved Wishlist</h2>
              <p className="text-sm text-slate-600 mt-1">
                Books you saved for later. Move available titles directly to your cart.
              </p>

              {loading ? (
                <p className="py-10 text-center text-sm text-slate-500">Loading wishlist...</p>
              ) : wishlist.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-sm font-medium text-slate-900">Your wishlist is empty</p>
                  <button
                    type="button"
                    onClick={() => setTab('browse')}
                    className="mt-3 px-4 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium"
                  >
                    Explore Books
                  </button>
                </div>
              ) : (
                <div className="mt-6 divide-y divide-slate-100">
                  {wishlist.map((item) => (
                    <div
                      key={item.wishlist_item_id}
                      className="py-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <BookImage
                          src={item.primary_image}
                          alt={item.title}
                          className="w-14 h-20 rounded-md object-cover border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectBook(item.id)}
                            className="text-sm font-semibold text-slate-900 hover:text-emerald-800 truncate block"
                          >
                            {item.title}
                          </button>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {item.author} · {item.condition} ·{' '}
                            <span
                              className={
                                item.availability_status === 'available'
                                  ? 'text-emerald-800 font-medium'
                                  : 'text-red-700 font-medium'
                              }
                            >
                              {item.availability_status}
                            </span>
                          </p>
                          <p className="text-sm font-mono tabular-nums font-semibold text-emerald-900 mt-1">
                            {formatINR(item.selling_price)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={item.availability_status !== 'available'}
                          onClick={() => moveWishlistToCart(item.id)}
                          className="px-3.5 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
                        >
                          Add to Cart
                        </button>
                        <button
                          type="button"
                          onClick={() => removeFromWishlist(item.id)}
                          aria-label="Remove from wishlist"
                          className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'cart' && (
            <div className="grid lg:grid-cols-12 gap-8">
              {/* Cart Items */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-xl font-semibold text-slate-900">Shopping Cart</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Each second-hand listing is a single physical copy reserved on order confirmation.
                </p>

                {cartItems.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-sm font-medium text-slate-900">Your cart is empty</p>
                    <button
                      type="button"
                      onClick={() => setTab('browse')}
                      className="mt-3 px-4 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium"
                    >
                      Browse Marketplace
                    </button>
                  </div>
                ) : (
                  <div className="mt-5 divide-y divide-slate-100">
                    {cartItems.map((item) => {
                      const unavailable =
                        item.approval_status !== 'approved' ||
                        item.availability_status !== 'available';
                      return (
                        <div
                          key={item.cart_item_id}
                          className="py-4 flex items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-4 min-w-0">
                            <BookImage
                              src={item.primary_image}
                              alt={item.title}
                              className="w-14 h-20 rounded-md object-cover border border-slate-200 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {item.title}
                              </p>
                              <p className="text-xs text-slate-600">
                                {item.author} · Seller: {item.seller_name}
                              </p>
                              <p className="text-sm font-mono tabular-nums font-semibold text-emerald-900 mt-1">
                                {formatINR(item.selling_price)}
                              </p>
                              {unavailable && (
                                <p className="text-xs font-medium text-red-700 mt-1">
                                  Unavailable ({item.availability_status}) — remove before checkout
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.book_id)}
                            aria-label={`Remove ${item.title} from cart`}
                            className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {cartItems.length > 0 && (
                  <div className="mt-6 pt-4 border-t border-slate-200 space-y-2 text-sm">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal ({cartSummary.availableCount} available book)</span>
                      <span className="font-mono tabular-nums">{formatINR(cartSummary.subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>ReBook Home Delivery</span>
                      <span className="font-mono tabular-nums">
                        {formatINR(cartSummary.deliveryCharge)}
                      </span>
                    </div>
                    <div className="flex justify-between text-base font-semibold text-slate-900 pt-2 border-t border-slate-100">
                      <span>Total Payable at Delivery</span>
                      <span className="font-mono tabular-nums text-emerald-900">
                        {formatINR(cartSummary.total)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Checkout Form */}
              <form
                onSubmit={handleCheckout}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
              >
                <div className="border-b border-slate-100 pb-3">
                  <h2 className="text-lg font-semibold text-slate-900">Delivery & Payment</h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Pay only when our courier delivers your books.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Customer Name
                  </label>
                  <input
                    type="text"
                    required
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Complete Delivery Address
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="Flat / House No., Street, Landmark"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">District</label>
                    <input
                      type="text"
                      required
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
                    <input
                      type="text"
                      required
                      value={stateVal}
                      onChange={(e) => setStateVal(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">PIN Code</label>
                    <input
                      type="text"
                      required
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Delivery / Pickup Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={pickupInstructions}
                    onChange={(e) => setPickupInstructions(e.target.value)}
                    placeholder="e.g. Call on arrival / Evening delivery preferred"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-700 mb-2">
                    Payment at Delivery (No Advance Payment)
                  </span>
                  <div className="space-y-2">
                    <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 cursor-pointer hover:border-emerald-700">
                      <input
                        type="radio"
                        name="paymethod"
                        checked={paymentMethod === 'cod'}
                        onChange={() => setPaymentMethod('cod')}
                        className="mt-0.5 text-emerald-800 focus:ring-emerald-700"
                      />
                      <span className="text-xs">
                        <strong className="block text-slate-900">Cash on Delivery (COD)</strong>
                        <span className="text-slate-600">
                          Pay {formatINR(cartSummary.total)} in cash when the book arrives.
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 cursor-pointer hover:border-emerald-700">
                      <input
                        type="radio"
                        name="paymethod"
                        checked={paymentMethod === 'upi_on_delivery'}
                        onChange={() => setPaymentMethod('upi_on_delivery')}
                        className="mt-0.5 text-emerald-800 focus:ring-emerald-700"
                      />
                      <span className="text-xs">
                        <strong className="block text-slate-900">
                          GPay / UPI at Delivery Time
                        </strong>
                        <span className="text-slate-600">
                          Scan ReBook’s authorized UPI QR code shown by our courier upon delivery.
                        </span>
                      </span>
                    </label>
                  </div>
                </div>

                {hasUnavailableInCart && (
                  <p className="text-xs text-red-700 font-medium">
                    Remove unavailable books from your cart before confirming your order.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={
                    placingOrder || cartItems.length === 0 || hasUnavailableInCart
                  }
                  className="w-full py-3 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {placingOrder
                    ? 'Confirming Order...'
                    : `Confirm Order (${formatINR(cartSummary.total)} at Delivery)`}
                </button>
              </form>
            </div>
          )}

          {tab === 'orders' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-xl font-semibold text-slate-900">My Orders & Tracking</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Track courier progress, payment verification, or review delivered books.
                </p>

                {orders.length === 0 ? (
                  <div className="py-12 text-center">
                    <p className="text-sm font-medium text-slate-900">No orders placed yet</p>
                    <button
                      type="button"
                      onClick={() => setTab('browse')}
                      className="mt-3 px-4 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium"
                    >
                      Find a Book
                    </button>
                  </div>
                ) : (
                  <div className="mt-6 space-y-5">
                    {orders.map((order) => {
                      const canCancel =
                        ['Placed', 'Confirmed', 'Assigned'].includes(order.order_status) &&
                        !['Pickup Completed', 'Out for Delivery', 'Delivered'].includes(
                          order.delivery_status
                        );
                      return (
                        <div
                          key={order.id}
                          className="border border-slate-200 rounded-xl p-5 space-y-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                            <div>
                              <span className="font-mono text-sm font-semibold text-slate-900">
                                {order.order_number}
                              </span>
                              <span className="mx-2 text-slate-300">·</span>
                              <span className="text-xs text-slate-500 font-mono tabular-nums">
                                {new Date(order.created_at + 'Z').toLocaleString('en-IN')}
                              </span>
                            </div>
                            <div className="text-xs font-medium text-slate-800">
                              Order: <strong className="text-emerald-900">{order.order_status}</strong>
                              <span className="mx-2 text-slate-300">|</span>
                              Delivery: <strong>{order.delivery_status || 'Unassigned'}</strong>
                              <span className="mx-2 text-slate-300">|</span>
                              Payment: <strong>{order.payment_status}</strong>
                            </div>
                          </div>

                          <div className="divide-y divide-slate-100">
                            {order.items.map((item: any) => (
                              <div
                                key={item.id}
                                className="py-3 flex flex-wrap items-center justify-between gap-4"
                              >
                                <div className="flex items-center gap-3">
                                  <BookImage
                                    src={item.primary_image}
                                    alt={item.book_title}
                                    className="w-12 h-16 rounded object-cover border border-slate-200"
                                  />
                                  <div>
                                    <p className="text-sm font-semibold text-slate-900">
                                      {item.book_title}
                                    </p>
                                    <p className="text-xs text-slate-600">
                                      {item.author} · Seller: {item.seller_name}
                                    </p>
                                    <p className="text-xs font-mono tabular-nums text-emerald-900 mt-0.5">
                                      {formatINR(item.unit_price)}
                                    </p>
                                  </div>
                                </div>

                                {order.order_status === 'Completed' && !item.review_id && (
                                  <button
                                    type="button"
                                    onClick={() => setReviewItem(item)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-700 text-emerald-900 text-xs font-medium hover:bg-emerald-50"
                                  >
                                    <Star className="w-3.5 h-3.5" />
                                    <span>Write Review</span>
                                  </button>
                                )}
                                {item.review_id && (
                                  <span className="inline-flex items-center gap-1 text-xs text-emerald-800 font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Reviewed</span>
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>

                          <div className="grid sm:grid-cols-2 gap-4 bg-slate-50 rounded-lg p-3.5 text-xs">
                            <div>
                              <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-emerald-800" />
                                <span>Delivery Address</span>
                              </p>
                              <p className="text-slate-600 mt-1">
                                {order.recipient_name} ({order.mobile})
                                <br />
                                {order.delivery_address}, {order.city}, {order.district},{' '}
                                {order.state} - {order.pincode}
                              </p>
                            </div>
                            <div className="flex flex-col justify-between">
                              <div>
                                <p className="font-semibold text-slate-900">
                                  Payment ({order.payment_method === 'cod' ? 'Cash on Delivery' : 'GPay / UPI at Delivery'})
                                </p>
                                <p className="text-slate-700 font-mono tabular-nums mt-1">
                                  Books {formatINR(order.subtotal_amount)} + Delivery{' '}
                                  {formatINR(order.delivery_charge)} ={' '}
                                  <strong>{formatINR(order.total_amount)}</strong>
                                </p>
                                {order.transaction_ref && (
                                  <p className="text-emerald-800 font-mono mt-0.5">
                                    UTR Ref: {order.transaction_ref}
                                  </p>
                                )}
                                {order.delivery_person_name && (
                                  <p className="text-slate-600 mt-1">
                                    Courier: {order.delivery_person_name} ({order.delivery_person_phone})
                                  </p>
                                )}
                              </div>
                              {canCancel && (
                                <div className="mt-2 flex justify-end">
                                  <button
                                    type="button"
                                    onClick={() => setCancelOrderTarget(order)}
                                    className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium"
                                  >
                                    Cancel Order
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'profile' && <ProfileSettingsPanel />}
        </div>
      </div>

      {/* Cancel Order Confirmation */}
      <ConfirmModal
        open={Boolean(cancelOrderTarget)}
        title={`Cancel Order ${cancelOrderTarget?.order_number || ''}?`}
        message="This will cancel your order and immediately release the book back to the public marketplace."
        confirmLabel="Yes, Cancel Order"
        danger
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelOrderTarget(null)}
      />

      {/* Post-Delivery Review Modal */}
      {reviewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 px-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitReview}
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-semibold text-slate-900">
              Review "{reviewItem.book_title}"
            </h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Book Condition (1–5)
                </label>
                <select
                  value={bookRating}
                  onChange={(e) => setBookRating(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} Stars
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Seller Rating (1–5)
                </label>
                <select
                  value={sellerRating}
                  onChange={(e) => setSellerRating(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} Stars
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Review Comment
              </label>
              <textarea
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share how the book condition and packaging were..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewItem(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReview}
                className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium disabled:opacity-50"
              >
                {submittingReview ? 'Submitting...' : 'Submit Review'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
