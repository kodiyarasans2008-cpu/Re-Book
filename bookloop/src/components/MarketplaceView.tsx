import { useCallback, useEffect, useState } from 'react';
import { Heart, Search, ShoppingBag, SlidersHorizontal, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatINR } from '../lib/api';
import { BookImage } from './BookImage';

interface MarketplaceViewProps {
  onSelectBook: (bookId: number) => void;
  onRequireAuth: () => void;
  onGoToSell: () => void;
  onCartUpdated?: () => void;
}

export function MarketplaceView({
  onSelectBook,
  onRequireAuth,
  onGoToSell,
  onCartUpdated,
}: MarketplaceViewProps) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [categories, setCategories] = useState<Array<any>>([]);
  const [books, setBooks] = useState<Array<any>>([]);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [condition, setCondition] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [sort, setSort] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (categoryId) params.set('categoryId', categoryId);
      if (condition) params.set('condition', condition);
      if (maxPrice) params.set('maxPrice', maxPrice);
      params.set('sort', sort);

      const [catRes, bookRes] = await Promise.all([
        apiFetch<{ categories: Array<any> }>('/api/categories'),
        apiFetch<{ books: Array<any> }>(`/api/books?${params.toString()}`),
      ]);
      setCategories(catRes.categories);
      setBooks(bookRes.books);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [q, categoryId, condition, maxPrice, sort, showToast]);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  const handleQuickAddCart = async (book: any) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (user.role !== 'buyer') {
      showToast('Switch to a Buyer account to add books to your cart.', 'info');
      return;
    }
    try {
      await apiFetch('/api/buyer/cart', {
        method: 'POST',
        body: JSON.stringify({ bookId: book.id }),
      });
      showToast(`Added "${book.title}" to cart.`, 'success');
      onCartUpdated?.();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleWishlist = async (book: any) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (user.role !== 'buyer') {
      showToast('Switch to a Buyer account to save books to your wishlist.', 'info');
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
    <div>
      {/* 1. Split Editorial Storefront Hero */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold tracking-wider text-emerald-800 uppercase">
                ReBook – Sustainable Book Marketplace
              </p>
              <h1
                style={{ textWrap: 'balance' }}
                className="mt-3 text-4xl sm:text-5xl font-semibold text-slate-900 leading-[1.1] tracking-tight"
              >
                Give Pre-Loved Books a Second Life.
              </h1>
              <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-xl">
                Buy pre-loved textbooks, academic editions, and timeless novels from fellow readers—or list your used books straight from your camera with ReBook doorstep delivery and Cash or GPay/UPI on arrival.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href="#catalog"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Browse Marketplace</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={onGoToSell}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-slate-300 hover:border-emerald-700 hover:bg-emerald-50/50 text-slate-900 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Sell Your Used Books</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="bg-[#F4F7F4] border border-emerald-900/10 rounded-xl p-6 sm:p-8 flex flex-col justify-center">
                <p className="text-xs font-semibold tracking-wider text-emerald-800 uppercase mb-3">
                  Our Sustainability Mission
                </p>
                <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                  Our platform promotes sustainability by giving pre-loved books a second life through buying, selling, and reusing. Instead of allowing unused books to become waste, we connect sellers with readers who need affordable books, encouraging a circular economy and responsible consumption. By extending the lifespan of books, we help reduce unnecessary paper demand, conserve natural resources, and minimize environmental impact. With affordable pricing and doorstep delivery, our platform makes sustainable reading simple, accessible, and convenient. Our mission is to build a community where every book gets another chance to create knowledge while contributing to a greener and more sustainable future.
                </p>
              </div>
            </div>
          </div>

          {/* 4-column metric strip directly below hero split */}
          <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-900">100%</p>
              <p className="mt-1 text-xs text-slate-600">Admin-reviewed book listings before publishing</p>
            </div>
            <div>
              <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-900">₹30</p>
              <p className="mt-1 text-xs text-slate-600">Flat ReBook doorstep pickup & home delivery</p>
            </div>
            <div>
              <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-900">COD / UPI</p>
              <p className="mt-1 text-xs text-slate-600">Pay at your doorstep with Cash or GPay QR</p>
            </div>
            <div>
              <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-900">Up to 70%</p>
              <p className="mt-1 text-xs text-slate-600">Typical savings compared to new retail MRP</p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Catalog Search, Filter & Collection Grid */}
      <section id="catalog" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200">
          <div>
            <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900">
              Available Books
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Search by title, author, subject, or ISBN. Every copy is inspected and approved.
            </p>
          </div>

          {/* Search & Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[230px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search title, author, subject..."
                aria-label="Search books"
                className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              aria-label="Filter by condition"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none"
            >
              <option value="">All Conditions</option>
              <option value="Like New">Like New</option>
              <option value="Good">Good</option>
              <option value="Fair">Fair</option>
              <option value="Acceptable">Acceptable</option>
            </select>

            <select
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              aria-label="Filter by maximum price"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none"
            >
              <option value="">Any Price</option>
              <option value="300">Under ₹300</option>
              <option value="500">Under ₹500</option>
              <option value="800">Under ₹800</option>
            </select>

            <div className="inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-4 h-4 text-slate-500" />
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as any)}
                aria-label="Sort books"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-700 focus:outline-none"
              >
                <option value="newest">Newest Listings</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-5 flex items-center gap-1.5 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => setCategoryId('')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              categoryId === ''
                ? 'bg-emerald-800 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:border-emerald-700'
            }`}
          >
            All Departments
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryId(String(cat.id))}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryId === String(cat.id)
                  ? 'bg-emerald-800 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:border-emerald-700'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white border border-slate-200 rounded-xl p-4 h-[420px] animate-pulse"
              >
                <div className="w-full h-72 bg-slate-100 rounded-lg" />
                <div className="mt-4 h-4 w-2/3 bg-slate-100 rounded" />
                <div className="mt-2 h-4 w-1/2 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : books.length === 0 ? (
          <div className="mt-10 bg-white border border-slate-200 rounded-xl p-12 text-center">
            <p className="text-base font-medium text-slate-900">No matching books found</p>
            <p className="mt-1 text-sm text-slate-600">
              Try clearing your search filters or list a book yourself to grow the catalog.
            </p>
            <button
              type="button"
              onClick={() => {
                setQ('');
                setCategoryId('');
                setCondition('');
                setMaxPrice('');
              }}
              className="mt-4 px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {books.map((book) => {
              const discount =
                book.original_price > book.selling_price
                  ? Math.round(
                      ((book.original_price - book.selling_price) / book.original_price) * 100
                    )
                  : 0;
              return (
                <article
                  key={book.id}
                  className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
                >
                  <button
                    type="button"
                    onClick={() => onSelectBook(book.id)}
                    className="relative aspect-[3/4] w-full bg-[#F4F6F4] overflow-hidden text-left"
                  >
                    <BookImage
                      src={book.primary_image}
                      alt={book.title}
                      title={book.title}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <span className="truncate">{book.category_name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0">{book.condition}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectBook(book.id)}
                        className="mt-1.5 text-left block w-full"
                      >
                        <h3 className="text-base font-semibold text-slate-900 line-clamp-1 group-hover:text-emerald-800 transition-colors">
                          {book.title}
                        </h3>
                      </button>
                      <p className="mt-0.5 text-sm text-slate-600 line-clamp-1">{book.author}</p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                      <div className="flex items-baseline gap-2">
                        <span className="text-base font-semibold font-mono tabular-nums text-emerald-900">
                          {formatINR(book.selling_price)}
                        </span>
                        {discount > 0 && (
                          <span className="text-xs font-mono tabular-nums text-slate-400 line-through">
                            {formatINR(book.original_price)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleWishlist(book)}
                          aria-label={`Save ${book.title} to wishlist`}
                          className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-emerald-800 hover:border-emerald-300 transition-colors"
                        >
                          <Heart className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickAddCart(book)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Sustainability Mission & How ReBook Works */}
      <section id="how-it-works" className="bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-12">
          {/* Sustainability Editorial Block */}
          <div className="grid lg:grid-cols-12 gap-8 items-stretch border-b border-slate-200 pb-12">
            <div className="lg:col-span-5 flex flex-col justify-center">
              <p className="text-xs font-semibold tracking-wider text-emerald-800 uppercase">
                Sustainable Reading & Circular Economy
              </p>
              <h2
                style={{ textWrap: 'balance' }}
                className="mt-2 text-2xl sm:text-3xl font-semibold text-slate-900 leading-tight"
              >
                Every Reused Book Conserves Resources for a Greener Future.
              </h2>
              <div className="mt-6 grid grid-cols-3 gap-4 border-t border-slate-100 pt-5">
                <div>
                  <p className="text-sm font-semibold text-emerald-900">Circular Reuse</p>
                  <p className="text-xs text-slate-600 mt-0.5">Extending book lifespan</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-emerald-900">Less Paper Waste</p>
                  <p className="text-xs text-slate-600 mt-0.5">Lower print demand</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-emerald-900">Fair Access</p>
                  <p className="text-xs text-slate-600 mt-0.5">Affordable knowledge</p>
                </div>
              </div>
            </div>
            <div className="lg:col-span-7">
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-[#F4F6F4] h-64 sm:h-80 lg:h-full min-h-[280px]">
                <img
                  src="/src/assets/images/hero_bookloop_collection_1796740847657.jpg"
                  alt="Curated stack of second-hand hardcover and paperback books on an oak table"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          <div>
            <div className="max-w-2xl">
              <h3 className="text-xl sm:text-2xl font-semibold text-slate-900">
                Simple, Verified Reuse from Shelf to Doorstep
              </h3>
              <p className="mt-1.5 text-sm text-slate-600">
                No blind advance payments, no abandoned listings—every order is tracked end-to-end by ReBook.
              </p>
            </div>
            <div className="mt-8 grid md:grid-cols-3 gap-8">
              <div className="border-t-2 border-emerald-800 pt-4">
                <p className="text-xs font-mono text-emerald-800 font-semibold">01. Capture & Review</p>
                <h4 className="mt-2 text-base font-semibold text-slate-900">
                  Sellers snap real book photos
                </h4>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  Upload straight from your mobile camera or gallery. ReBook administrators verify condition and pricing before listing.
                </p>
              </div>
              <div className="border-t-2 border-emerald-800 pt-4">
                <p className="text-xs font-mono text-emerald-800 font-semibold">02. Managed Pickup</p>
                <h4 className="mt-2 text-base font-semibold text-slate-900">
                  Dedicated ReBook couriers
                </h4>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  When you order, the book is reserved exclusively for you and collected by an approved ReBook delivery partner.
                </p>
              </div>
              <div className="border-t-2 border-emerald-800 pt-4">
                <p className="text-xs font-mono text-emerald-800 font-semibold">03. Pay on Arrival</p>
                <h4 className="mt-2 text-base font-semibold text-slate-900">
                  Cash or GPay/UPI at your door
                </h4>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  Inspect your book upon delivery and pay via Cash on Delivery or scan our courier’s authorized ReBook UPI QR code.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
