import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BookPlus,
  IndianRupee,
  Layers,
  PackageCheck,
  User,
  Pencil,
  CheckCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatINR } from '../lib/api';
import { BookImage } from './BookImage';
import { BookPhotoCapture } from './BookPhotoCapture';
import { ProfileSettingsPanel } from './ProfileSettingsPanel';

type SellerTab = 'listings' | 'add' | 'orders' | 'earnings' | 'profile';

export function SellerDashboard({ initialTab = 'listings' }: { initialTab?: SellerTab }) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<SellerTab>(initialTab);
  const [categories, setCategories] = useState<Array<any>>([]);
  const [books, setBooks] = useState<Array<any>>([]);
  const [orders, setOrders] = useState<Array<any>>([]);
  const [earnings, setEarnings] = useState<{
    settlements: Array<any>;
    totals: {
      totalGross: number;
      totalCommission: number;
      totalNet: number;
      settledAmount: number;
      pendingAmount: number;
    };
  }>({
    settlements: [],
    totals: { totalGross: 0, totalCommission: 0, totalNet: 0, settledAmount: 0, pendingAmount: 0 },
  });
  const [listingFilter, setListingFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'sold'>('all');

  // Add/Edit Book Form state
  const [editingBookId, setEditingBookId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [isbn, setIsbn] = useState('');
  const [edition, setEdition] = useState('');
  const [subject, setSubject] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [originalPrice, setOriginalPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [condition, setCondition] = useState<'Like New' | 'Good' | 'Fair' | 'Acceptable'>('Good');
  const [description, setDescription] = useState('');
  const [newImages, setNewImages] = useState<string[]>([]);
  const [existingImages, setExistingImages] = useState<Array<{ id: number; image_url: string }>>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [catRes, bookRes, ordRes, earnRes] = await Promise.all([
        apiFetch<{ categories: Array<any> }>('/api/categories'),
        apiFetch<{ books: Array<any> }>('/api/seller/books'),
        apiFetch<{ orders: Array<any> }>('/api/seller/orders'),
        apiFetch<any>('/api/seller/earnings'),
      ]);
      setCategories(catRes.categories);
      if (!categoryId && catRes.categories[0]) {
        setCategoryId(String(catRes.categories[0].id));
      }
      setBooks(bookRes.books);
      setOrders(ordRes.orders);
      setEarnings(earnRes);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  }, [categoryId, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const resetForm = () => {
    setEditingBookId(null);
    setTitle('');
    setAuthor('');
    setIsbn('');
    setEdition('');
    setSubject('');
    if (categories[0]) setCategoryId(String(categories[0].id));
    setOriginalPrice('');
    setSellingPrice('');
    setCondition('Good');
    setDescription('');
    setNewImages([]);
    setExistingImages([]);
  };

  const startEditBook = (book: any) => {
    setEditingBookId(book.id);
    setTitle(book.title);
    setAuthor(book.author);
    setIsbn(book.isbn || '');
    setEdition(book.edition || '');
    setSubject(book.subject || '');
    setCategoryId(String(book.category_id));
    setOriginalPrice(String(book.original_price));
    setSellingPrice(String(book.selling_price));
    setCondition(book.condition);
    setDescription(book.description || '');
    setExistingImages(book.images || []);
    setNewImages([]);
    setTab('add');
  };

  const handleSubmitBook = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingBookId) {
        await apiFetch(`/api/seller/books/${editingBookId}`, {
          method: 'PUT',
          body: JSON.stringify({
            title,
            author,
            isbn,
            edition,
            subject,
            categoryId: Number(categoryId),
            originalPrice: Number(originalPrice),
            sellingPrice: Number(sellingPrice),
            condition,
            description,
            keepImageIds: existingImages.map((i) => i.id),
            newImages,
          }),
        });
        showToast('Book updated and sent for Administrator approval.', 'success');
      } else {
        await apiFetch('/api/seller/books', {
          method: 'POST',
          body: JSON.stringify({
            title,
            author,
            isbn,
            edition,
            subject,
            categoryId: Number(categoryId),
            originalPrice: Number(originalPrice),
            sellingPrice: Number(sellingPrice),
            condition,
            description,
            images: newImages,
          }),
        });
        showToast('Book listed! Pending Administrator approval before going live.', 'success');
      }
      resetForm();
      await loadData();
      setTab('listings');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleAvailability = async (book: any) => {
    const next = book.availability_status === 'available' ? 'unavailable' : 'available';
    try {
      await apiFetch(`/api/seller/books/${book.id}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ availabilityStatus: next }),
      });
      showToast(`Marked "${book.title}" as ${next}.`, 'info');
      loadData();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const markReadyForPickup = async (orderId: number) => {
    try {
      await apiFetch(`/api/seller/orders/${orderId}/mark-ready`, { method: 'POST' });
      showToast('Order marked ready for ReBook courier pickup.', 'success');
      loadData();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const filteredBooks = books.filter((b) => {
    if (listingFilter === 'all') return true;
    if (listingFilter === 'sold') return b.availability_status === 'sold';
    return b.approval_status === listingFilter;
  });

  const navItems: Array<{ id: SellerTab; label: string; icon: any; count?: number }> = [
    { id: 'listings', label: 'My Listings', icon: Layers, count: books.length },
    { id: 'add', label: editingBookId ? 'Edit Listing' : 'Add a Book', icon: BookPlus },
    { id: 'orders', label: 'Seller Orders', icon: PackageCheck, count: orders.length },
    { id: 'earnings', label: 'Earnings & Payouts', icon: IndianRupee },
    { id: 'profile', label: 'Seller Profile', icon: User },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        <aside className="lg:w-64 shrink-0">
          <div className="bg-white border border-slate-200 rounded-xl p-4 sticky top-24">
            <div className="pb-3 mb-3 border-b border-slate-100">
              <p className="text-xs font-medium text-slate-500">Seller Console</p>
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
                    onClick={() => {
                      if (item.id === 'add' && tab !== 'add') resetForm();
                      setTab(item.id);
                    }}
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

        <div className="flex-1 min-w-0">
          {tab === 'listings' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">My Book Listings</h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Every new or edited book is reviewed by an Administrator before entering the marketplace.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setTab('add');
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium whitespace-nowrap shrink-0"
                >
                  <BookPlus className="w-4 h-4" />
                  <span>Add a Book</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg w-fit">
                {(['all', 'pending', 'approved', 'rejected', 'sold'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setListingFilter(f)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                      listingFilter === f
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              {filteredBooks.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-sm font-medium text-slate-900">No books in this view</p>
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setTab('add');
                    }}
                    className="mt-3 px-4 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium"
                  >
                    Upload Your First Book
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredBooks.map((book) => (
                    <div
                      key={book.id}
                      className="py-4 flex flex-wrap items-start justify-between gap-4"
                    >
                      <div className="flex items-start gap-4 min-w-0 flex-1">
                        <BookImage
                          src={book.images?.[0]?.image_url}
                          alt={book.title}
                          className="w-16 h-22 rounded-md object-cover border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-slate-900">{book.title}</h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {book.author} · {book.category_name} · {book.condition}
                          </p>
                          <p className="text-sm font-mono tabular-nums text-emerald-900 font-semibold mt-1">
                            {formatINR(book.selling_price)}{' '}
                            <span className="text-xs text-slate-400 line-through font-normal">
                              {formatINR(book.original_price)}
                            </span>
                          </p>
                          <div className="mt-1.5 text-xs">
                            <span>
                              Approval:{' '}
                              <strong
                                className={
                                  book.approval_status === 'approved'
                                    ? 'text-emerald-800'
                                    : book.approval_status === 'rejected'
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                                }
                              >
                                {book.approval_status.toUpperCase()}
                              </strong>
                            </span>
                            <span className="mx-2 text-slate-300">|</span>
                            <span>
                              Stock: <strong>{book.availability_status.toUpperCase()}</strong>
                            </span>
                          </div>
                          {book.approval_status === 'rejected' && book.rejection_reason && (
                            <p className="mt-1.5 text-xs text-red-800 bg-red-50 border border-red-200 rounded px-2.5 py-1.5">
                              Admin Note: {book.rejection_reason}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {book.availability_status !== 'reserved' &&
                          book.availability_status !== 'sold' && (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditBook(book)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-800 hover:bg-slate-50"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>
                                  {book.approval_status === 'rejected' ? 'Edit & Resubmit' : 'Edit'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleAvailability(book)}
                                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {book.availability_status === 'available'
                                  ? 'Mark Unavailable'
                                  : 'Mark Available'}
                              </button>
                            </>
                          )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'add' && (
            <form
              onSubmit={handleSubmitBook}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">
                    {editingBookId ? 'Edit & Resubmit Book Listing' : 'Add a Book for Sale'}
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Capture live photos using your camera or upload from your device gallery.
                  </p>
                </div>
                {editingBookId && (
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      setTab('listings');
                    }}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <BookPhotoCapture
                newImages={newImages}
                onChangeNewImages={setNewImages}
                existingImages={existingImages}
                onRemoveExisting={(id) =>
                  setExistingImages((prev) => prev.filter((img) => img.id !== id))
                }
              />

              <div className="grid sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1">
                    Book Title
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Introduction to Algorithms"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1">
                    Author Name
                  </label>
                  <input
                    type="text"
                    required
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="e.g. Thomas H. Cormen"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1">
                    Subject
                  </label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Data Structures"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1">
                    Department / Category
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1">
                    Edition
                  </label>
                  <input
                    type="text"
                    value={edition}
                    onChange={(e) => setEdition(e.target.value)}
                    placeholder="e.g. 3rd Edition"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1">
                    ISBN (Optional)
                  </label>
                  <input
                    type="text"
                    value={isbn}
                    onChange={(e) => setIsbn(e.target.value)}
                    placeholder="978-..."
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1">
                    Original Price (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={originalPrice}
                    onChange={(e) => setOriginalPrice(e.target.value)}
                    placeholder="850"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1">
                    Selling Price (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    placeholder="390"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1">
                  Book Condition
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {(['Like New', 'Good', 'Fair', 'Acceptable'] as const).map((cond) => (
                    <button
                      key={cond}
                      type="button"
                      onClick={() => setCondition(cond)}
                      className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                        condition === cond
                          ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                          : 'border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {cond}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1">
                  Description & Notes on Condition
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe binding, page markings, highlights, or included supplements..."
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-3 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {submitting
                    ? 'Submitting Listing...'
                    : editingBookId
                    ? 'Save & Resubmit for Approval'
                    : 'Submit Book for Admin Approval'}
                </button>
              </div>
            </form>
          )}

          {tab === 'orders' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">Incoming Seller Orders</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Prepare ordered books for collection and track assigned ReBook couriers.
                </p>
              </div>

              {orders.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No buyer orders for your books yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {orders.map((ord) => (
                    <div
                      key={ord.order_item_id}
                      className="py-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-4">
                        <BookImage
                          src={ord.primary_image}
                          alt={ord.book_title}
                          className="w-14 h-20 rounded object-cover border border-slate-200 shrink-0"
                        />
                        <div>
                          <div className="flex items-center gap-2 text-xs font-mono text-slate-500">
                            <span>{ord.order_number}</span>
                            <span>·</span>
                            <span>{formatINR(ord.unit_price)}</span>
                          </div>
                          <p className="text-base font-semibold text-slate-900 mt-0.5">
                            {ord.book_title}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Order: <strong>{ord.order_status}</strong> · Delivery:{' '}
                            <strong>{ord.delivery_status || 'Unassigned'}</strong> · Destination:{' '}
                            {ord.buyer_city}
                          </p>
                          {ord.pickup_instructions && (
                            <p className="text-xs text-slate-500 mt-1">
                              Buyer Note: {ord.pickup_instructions}
                            </p>
                          )}
                          {ord.delivery_person_name && (
                            <p className="text-xs text-emerald-800 mt-1">
                              Assigned Courier: {ord.delivery_person_name} ({ord.delivery_person_phone})
                            </p>
                          )}
                        </div>
                      </div>

                      {ord.order_status === 'Placed' && (
                        <button
                          type="button"
                          onClick={() => markReadyForPickup(ord.order_id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium whitespace-nowrap"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Mark Ready for Pickup</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'earnings' && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Total Gross Sales</p>
                  <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {formatINR(earnings.totals.totalGross)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Platform Commission (5%)</p>
                  <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-700">
                    {formatINR(earnings.totals.totalCommission)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Pending Settlements</p>
                  <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-amber-700">
                    {formatINR(earnings.totals.pendingAmount)}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Completed Settlements</p>
                  <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-800">
                    {formatINR(earnings.totals.settledAmount)}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-lg font-semibold text-slate-900">Settlement History</h2>
                {earnings.settlements.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    Settlements are created once delivered orders are paid and reconciled.
                  </p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2.5 pr-4">Order</th>
                          <th className="py-2.5 pr-4">Book</th>
                          <th className="py-2.5 pr-4 text-right">Gross</th>
                          <th className="py-2.5 pr-4 text-right">Fee (5%)</th>
                          <th className="py-2.5 pr-4 text-right">Net Payable</th>
                          <th className="py-2.5 pr-4">Status</th>
                          <th className="py-2.5">Payout Ref</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {earnings.settlements.map((s) => (
                          <tr key={s.id}>
                            <td className="py-3 pr-4 font-mono text-xs">{s.order_number}</td>
                            <td className="py-3 pr-4 font-medium text-slate-900">{s.book_title}</td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums">
                              {formatINR(s.gross_amount)}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-500">
                              {formatINR(s.commission_amount)}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold text-emerald-900">
                              {formatINR(s.net_payable)}
                            </td>
                            <td className="py-3 pr-4 text-xs font-medium">
                              <span
                                className={
                                  s.settlement_status === 'Settled'
                                    ? 'text-emerald-800'
                                    : 'text-amber-700'
                                }
                              >
                                {s.settlement_status}
                              </span>
                            </td>
                            <td className="py-3 font-mono text-xs text-slate-600">
                              {s.settlement_ref || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'profile' && <ProfileSettingsPanel />}
        </div>
      </div>
    </div>
  );
}
