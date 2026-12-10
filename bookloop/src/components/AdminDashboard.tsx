import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  BookCheck,
  Check,
  CreditCard,
  FileText,
  Truck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatINR } from '../lib/api';
import { BookImage } from './BookImage';
import { PasswordInput } from './PasswordInput';
import { ProfileSettingsPanel } from './ProfileSettingsPanel';

type AdminTab = 'analytics' | 'books' | 'users' | 'orders' | 'payments' | 'reports' | 'profile';

export function AdminDashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('analytics');
  const [analytics, setAnalytics] = useState<any>(null);
  const [books, setBooks] = useState<Array<any>>([]);
  const [bookFilter, setBookFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [users, setUsers] = useState<Array<any>>([]);
  const [orders, setOrders] = useState<Array<any>>([]);
  const [payments, setPayments] = useState<Array<any>>([]);
  const [settlements, setSettlements] = useState<Array<any>>([]);
  const [reports, setReports] = useState<{ auditLogs: Array<any>; categorySales: Array<any> }>({
    auditLogs: [],
    categorySales: [],
  });

  // Reject Book modal
  const [rejectTarget, setRejectTarget] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Create Delivery Partner modal/form
  const [showCreateCourier, setShowCreateCourier] = useState(false);
  const [dpFullName, setDpFullName] = useState('');
  const [dpUsername, setDpUsername] = useState('');
  const [dpEmail, setDpEmail] = useState('');
  const [dpPhone, setDpPhone] = useState('');
  const [dpVehicle, setDpVehicle] = useState('Two-Wheeler');
  const [dpLicense, setDpLicense] = useState('');
  const [dpArea, setDpArea] = useState('');
  const [dpPassword, setDpPassword] = useState('');

  // Assign Courier state per order
  const [assignSelect, setAssignSelect] = useState<Record<number, string>>({});

  // Settle Payout Modal
  const [settleTarget, setSettleTarget] = useState<any | null>(null);
  const [settleRef, setSettleRef] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [ana, bks, usr, ord, pay, setl, rep] = await Promise.all([
        apiFetch('/api/admin/analytics'),
        apiFetch<{ books: Array<any> }>(`/api/admin/books?status=${bookFilter}`),
        apiFetch<{ users: Array<any> }>('/api/admin/users'),
        apiFetch<{ orders: Array<any> }>('/api/admin/orders'),
        apiFetch<{ payments: Array<any> }>('/api/admin/payments'),
        apiFetch<{ settlements: Array<any> }>('/api/admin/settlements'),
        apiFetch<any>('/api/admin/reports'),
      ]);
      setAnalytics(ana);
      setBooks(bks.books);
      setUsers(usr.users);
      setOrders(ord.orders);
      setPayments(pay.payments);
      setSettlements(setl.settlements);
      setReports(rep);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  }, [bookFilter, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleBookDecision = async (bookId: number, decision: 'approve' | 'reject', reason = '') => {
    try {
      await apiFetch(`/api/admin/books/${bookId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, reason }),
      });
      showToast(`Book ${decision === 'approve' ? 'approved' : 'rejected'}.`, 'success');
      setRejectTarget(null);
      setRejectReason('');
      loadAll();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleDeliveryApproval = async (userId: number, decision: 'approve' | 'reject') => {
    try {
      await apiFetch(`/api/admin/users/${userId}/delivery-approval`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      showToast(
        `Delivery partner application ${decision === 'approve' ? 'approved' : 'rejected'}.`,
        'success'
      );
      loadAll();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleToggleUserActive = async (targetUser: any) => {
    try {
      await apiFetch(`/api/admin/users/${targetUser.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !targetUser.is_active }),
      });
      showToast(
        `${targetUser.full_name} ${targetUser.is_active ? 'deactivated' : 'activated'}.`,
        'info'
      );
      loadAll();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleCreateCourier = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/users/delivery', {
        method: 'POST',
        body: JSON.stringify({
          fullName: dpFullName,
          username: dpUsername,
          email: dpEmail,
          phone: dpPhone,
          vehicleType: dpVehicle,
          licenseNumber: dpLicense,
          serviceArea: dpArea,
          password: dpPassword,
        }),
      });
      showToast('Delivery partner account created and activated.', 'success');
      setShowCreateCourier(false);
      setDpFullName('');
      setDpUsername('');
      setDpEmail('');
      setDpPhone('');
      setDpLicense('');
      setDpArea('');
      setDpPassword('');
      loadAll();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleAssignDelivery = async (orderId: number) => {
    const dpId = Number(assignSelect[orderId]);
    if (!dpId) {
      showToast('Select a delivery partner first.', 'error');
      return;
    }
    try {
      await apiFetch(`/api/admin/orders/${orderId}/assign-delivery`, {
        method: 'POST',
        body: JSON.stringify({ deliveryPersonId: dpId }),
      });
      showToast('Delivery partner assigned.', 'success');
      loadAll();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleVerifyPayment = async (paymentId: number) => {
    try {
      await apiFetch(`/api/admin/payments/${paymentId}/verify`, { method: 'POST' });
      showToast('Payment verified.', 'success');
      loadAll();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleSettlePayout = async (e: FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    try {
      await apiFetch(`/api/admin/settlements/${settleTarget.id}/settle`, {
        method: 'POST',
        body: JSON.stringify({ settlementRef: settleRef }),
      });
      showToast('Seller settlement marked as Settled.', 'success');
      setSettleTarget(null);
      setSettleRef('');
      loadAll();
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const pendingDeliveryApplicants = users.filter(
    (u) => u.role === 'delivery' && u.approval_status === 'pending_approval'
  );
  const activeCouriers = users.filter(
    (u) => u.role === 'delivery' && u.approval_status === 'approved' && u.is_active
  );

  const navItems: Array<{ id: AdminTab; label: string; icon: any; badge?: number }> = [
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    {
      id: 'books',
      label: 'Book Approvals',
      icon: BookCheck,
      badge: analytics?.books?.pending_books || 0,
    },
    {
      id: 'users',
      label: 'Users & Couriers',
      icon: Users,
      badge: pendingDeliveryApplicants.length,
    },
    { id: 'orders', label: 'Orders & Dispatch', icon: Truck },
    { id: 'payments', label: 'Payments & Payouts', icon: CreditCard },
    { id: 'reports', label: 'Reports & Audit', icon: FileText },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        <aside className="lg:w-64 shrink-0">
          <div className="bg-white border border-slate-200 rounded-xl p-4 sticky top-24">
            <div className="pb-3 mb-3 border-b border-slate-100">
              <p className="text-xs font-medium text-slate-500">Administrator Console</p>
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
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          active ? 'text-emerald-100' : 'text-amber-700 font-semibold'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setTab('profile')}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tab === 'profile'
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>Account & Alerts</span>
              </button>
            </nav>
          </div>
        </aside>

        <div className="flex-1 min-w-0 space-y-6">
          {tab === 'analytics' && analytics && (
            <div className="space-y-6">
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Registered Users</p>
                  <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {analytics.users.total_users}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    {analytics.users.total_buyers} Buyers · {analytics.users.total_sellers} Sellers ·{' '}
                    {analytics.users.total_delivery} Couriers
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Books & Pending Queue</p>
                  <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {analytics.books.total_books}
                  </p>
                  <p className="mt-1 text-xs text-amber-700 font-medium tabular-nums">
                    {analytics.books.pending_books} Pending Approval · {analytics.books.sold_books} Sold
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Total Orders</p>
                  <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-slate-900">
                    {analytics.orders.total_orders}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    {analytics.orders.completed_orders} Completed · {analytics.orders.cancelled_orders} Cancelled
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Collected Payments</p>
                  <p className="mt-1 text-2xl font-semibold font-mono tabular-nums text-emerald-900">
                    {formatINR(analytics.payments.total_collected)}
                  </p>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    COD {formatINR(analytics.payments.cod_collected)} · UPI{' '}
                    {formatINR(analytics.payments.upi_collected)}
                  </p>
                </div>
              </div>

              {(analytics.books.pending_books > 0 ||
                analytics.users.pending_delivery_approvals > 0) && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Action Queue</h3>
                    <p className="text-sm text-slate-600 mt-0.5">
                      {analytics.books.pending_books} book listing(s) and{' '}
                      {analytics.users.pending_delivery_approvals} delivery partner application(s)
                      need your review.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setTab('books')}
                      className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-medium"
                    >
                      Review Books
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('users')}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-slate-800 text-xs font-medium"
                    >
                      Review Couriers
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'books' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">Book Listing Approvals</h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Inspect uploaded book photos and details before publishing to the marketplace.
                  </p>
                </div>
                <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['pending', 'approved', 'rejected', 'all'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setBookFilter(f)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize ${
                        bookFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {books.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No book listings in this status.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {books.map((book) => (
                    <div key={book.id} className="py-5 flex flex-col md:flex-row justify-between gap-5">
                      <div className="flex gap-4 min-w-0">
                        <div className="flex gap-2 shrink-0">
                          {(book.images?.length ? book.images : [null]).slice(0, 2).map((img: any, idx: number) => (
                            <BookImage
                              key={idx}
                              src={img?.image_url}
                              alt={book.title}
                              className="w-16 h-22 rounded-md object-cover border border-slate-200"
                            />
                          ))}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-slate-900">{book.title}</h3>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {book.author} · {book.category_name} · {book.condition} · Edition:{' '}
                            {book.edition || 'Standard'}
                          </p>
                          <p className="text-sm font-mono tabular-nums text-emerald-900 font-semibold mt-1">
                            Selling {formatINR(book.selling_price)} (MRP {formatINR(book.original_price)})
                          </p>
                          <p className="text-xs text-slate-600 mt-1">
                            Seller: <strong>{book.seller_name}</strong> ({book.seller_email})
                          </p>
                          {book.description && (
                            <p className="text-xs text-slate-600 mt-1.5 max-w-2xl">
                              {book.description}
                            </p>
                          )}
                          {book.rejection_reason && (
                            <p className="text-xs text-red-700 mt-1">
                              Rejection Reason: {book.rejection_reason}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-start gap-2 shrink-0">
                        {book.approval_status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => handleBookDecision(book.id, 'approve')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                        )}
                        {book.approval_status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => setRejectTarget(book)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-6">
              {/* Pending Delivery Partner Applications */}
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">
                      Delivery Partner Approval Requests
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Delivery personnel who signed up publicly require your approval before signing in.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateCourier((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Create Delivery Account</span>
                  </button>
                </div>

                {showCreateCourier && (
                  <form
                    onSubmit={handleCreateCourier}
                    className="mt-5 p-5 rounded-xl border border-slate-200 bg-slate-50 space-y-4"
                  >
                    <h3 className="text-sm font-semibold text-slate-900">
                      Create Pre-Approved Delivery Partner
                    </h3>
                    <div className="grid sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        placeholder="Full Name"
                        value={dpFullName}
                        onChange={(e) => setDpFullName(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Username"
                        value={dpUsername}
                        onChange={(e) => setDpUsername(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <input
                        type="email"
                        required
                        placeholder="Email"
                        value={dpEmail}
                        onChange={(e) => setDpEmail(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <input
                        type="tel"
                        required
                        placeholder="Mobile Number"
                        value={dpPhone}
                        onChange={(e) => setDpPhone(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <input
                        type="text"
                        required
                        placeholder="License / ID Number"
                        value={dpLicense}
                        onChange={(e) => setDpLicense(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Service Area"
                        value={dpArea}
                        onChange={(e) => setDpArea(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3 items-end">
                      <select
                        value={dpVehicle}
                        onChange={(e) => setDpVehicle(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"
                      >
                        <option value="Two-Wheeler">Two-Wheeler</option>
                        <option value="Electric Scooter">Electric Scooter</option>
                        <option value="Bicycle">Bicycle</option>
                        <option value="Four-Wheeler Van">Four-Wheeler Van</option>
                      </select>
                      <PasswordInput
                        id="admin-create-dp-pw"
                        label="Initial Password"
                        required
                        value={dpPassword}
                        onChange={(e) => setDpPassword(e.target.value)}
                        placeholder="Min 8 chars, letters + numbers"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCreateCourier(false)}
                        className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-medium"
                      >
                        Create & Activate Courier
                      </button>
                    </div>
                  </form>
                )}

                {pendingDeliveryApplicants.length === 0 ? (
                  <p className="py-6 text-sm text-slate-500">
                    No pending delivery partner applications.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-slate-100">
                    {pendingDeliveryApplicants.map((u) => (
                      <div
                        key={u.id}
                        className="py-4 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {u.full_name} (@{u.username})
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5">
                            {u.email} · {u.phone}
                          </p>
                          <p className="text-xs text-slate-700 mt-1">
                            Vehicle: <strong>{u.vehicle_type}</strong> · License:{' '}
                            <span className="font-mono">{u.license_number}</span> · Zone:{' '}
                            <strong>{u.service_area}</strong>
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDeliveryApproval(u.id, 'approve')}
                            className="px-3.5 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium"
                          >
                            Approve Courier
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeliveryApproval(u.id, 'reject')}
                            className="px-3.5 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* All Users Directory */}
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-lg font-semibold text-slate-900">All Platform Users</h2>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 pr-4">Name</th>
                        <th className="py-2.5 pr-4">Role</th>
                        <th className="py-2.5 pr-4">Contact</th>
                        <th className="py-2.5 pr-4">Approval</th>
                        <th className="py-2.5 pr-4">Status</th>
                        <th className="py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="py-3 pr-4">
                            <p className="font-medium text-slate-900">{u.full_name}</p>
                            <p className="text-xs text-slate-500">@{u.username}</p>
                          </td>
                          <td className="py-3 pr-4 text-xs uppercase font-medium text-slate-700">
                            {u.role}
                          </td>
                          <td className="py-3 pr-4 text-xs text-slate-600">
                            {u.email}
                            {u.phone && <span className="block font-mono">{u.phone}</span>}
                          </td>
                          <td className="py-3 pr-4 text-xs">
                            <span
                              className={
                                u.approval_status === 'approved'
                                  ? 'text-emerald-800'
                                  : u.approval_status === 'pending_approval'
                                  ? 'text-amber-700 font-medium'
                                  : 'text-red-700'
                              }
                            >
                              {u.approval_status}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-xs">
                            {u.is_active ? 'Active' : 'Deactivated'}
                          </td>
                          <td className="py-3 text-right">
                            {u.id !== user?.id && (
                              <button
                                type="button"
                                onClick={() => handleToggleUserActive(u)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {u.is_active ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'orders' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">
                  Order Management & Courier Assignment
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Assign or reassign available approved delivery personnel to customer orders.
                </p>
              </div>

              {orders.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">No orders placed yet.</p>
              ) : (
                <div className="space-y-4">
                  {orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="border border-slate-200 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono text-sm font-semibold text-slate-900">
                            {ord.order_number}
                          </span>
                          <span className="mx-2 text-slate-300">·</span>
                          <span className="text-xs text-slate-600">
                            Buyer: <strong>{ord.buyer_name}</strong> ({ord.city})
                          </span>
                        </div>
                        <div className="text-xs font-medium">
                          Order: <strong className="text-emerald-900">{ord.order_status}</strong>
                          <span className="mx-2 text-slate-300">|</span>
                          Delivery: <strong>{ord.delivery_status || 'Unassigned'}</strong>
                          <span className="mx-2 text-slate-300">|</span>
                          <span className="font-mono">{formatINR(ord.total_amount)}</span>
                        </div>
                      </div>

                      <div className="text-xs text-slate-600">
                        Books:{' '}
                        {ord.items
                          .map((i: any) => `"${i.book_title}" (Seller: ${i.seller_name})`)
                          .join(', ')}
                      </div>

                      {ord.failure_reason && (
                        <p className="text-xs text-red-700">
                          Delivery Alert: {ord.failure_reason}
                        </p>
                      )}

                      {ord.order_status !== 'Completed' && ord.order_status !== 'Cancelled' && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                          <select
                            value={
                              assignSelect[ord.id] ??
                              (ord.delivery_person_id ? String(ord.delivery_person_id) : '')
                            }
                            onChange={(e) =>
                              setAssignSelect((prev) => ({ ...prev, [ord.id]: e.target.value }))
                            }
                            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                          >
                            <option value="">Select approved courier...</option>
                            {activeCouriers.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.full_name} ({c.service_area})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleAssignDelivery(ord.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium"
                          >
                            {ord.delivery_person_id ? 'Reassign Courier' : 'Assign Courier'}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'payments' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-lg font-semibold text-slate-900">
                  Payment Records (COD & Delivery UPI)
                </h2>
                {payments.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">No payment records yet.</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2 pr-4">Order</th>
                          <th className="py-2 pr-4">Buyer</th>
                          <th className="py-2 pr-4">Courier</th>
                          <th className="py-2 pr-4">Method</th>
                          <th className="py-2 pr-4 text-right">Amount</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2 pr-4">Ref</th>
                          <th className="py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {payments.map((p) => (
                          <tr key={p.id}>
                            <td className="py-3 pr-4 font-mono text-xs">{p.order_number}</td>
                            <td className="py-3 pr-4">{p.buyer_name}</td>
                            <td className="py-3 pr-4 text-xs text-slate-600">
                              {p.delivery_person_name || '—'}
                            </td>
                            <td className="py-3 pr-4 text-xs">
                              {p.payment_method === 'cod' ? 'COD' : 'GPay / UPI'}
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold">
                              {formatINR(p.total_amount)}
                            </td>
                            <td className="py-3 pr-4 text-xs font-medium">{p.payment_status}</td>
                            <td className="py-3 pr-4 font-mono text-xs text-slate-500">
                              {p.transaction_ref || '—'}
                            </td>
                            <td className="py-3 text-right">
                              {p.payment_status === 'Collected' && (
                                <button
                                  type="button"
                                  onClick={() => handleVerifyPayment(p.id)}
                                  className="px-3 py-1 rounded-lg bg-emerald-800 text-white text-xs font-medium"
                                >
                                  Verify
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-lg font-semibold text-slate-900">Seller Settlements</h2>
                {settlements.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500">
                    No seller settlements generated yet.
                  </p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="text-xs text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2 pr-4">Order</th>
                          <th className="py-2 pr-4">Seller</th>
                          <th className="py-2 pr-4">Book</th>
                          <th className="py-2 pr-4 text-right">Net Payable</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {settlements.map((s) => (
                          <tr key={s.id}>
                            <td className="py-3 pr-4 font-mono text-xs">{s.order_number}</td>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-slate-900">{s.seller_name}</p>
                              {s.seller_upi && (
                                <p className="text-xs font-mono text-slate-500">{s.seller_upi}</p>
                              )}
                            </td>
                            <td className="py-3 pr-4 text-xs">{s.book_title}</td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold text-emerald-900">
                              {formatINR(s.net_payable)}
                            </td>
                            <td className="py-3 pr-4 text-xs font-medium">
                              {s.settlement_status}
                              {s.settlement_ref && (
                                <span className="block font-mono text-slate-500">
                                  Ref: {s.settlement_ref}
                                </span>
                              )}
                            </td>
                            <td className="py-3 text-right">
                              {s.settlement_status === 'Pending Settlement' && (
                                <button
                                  type="button"
                                  onClick={() => setSettleTarget(s)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-medium"
                                >
                                  Mark Settled
                                </button>
                              )}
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

          {tab === 'reports' && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-lg font-semibold text-slate-900">
                  Category Listing & Sales Report
                </h2>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2 pr-4">Department</th>
                        <th className="py-2 pr-4 text-right">Listed Books</th>
                        <th className="py-2 pr-4 text-right">Sold Books</th>
                        <th className="py-2 text-right">Completed Sales</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reports.categorySales.map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-3 pr-4 font-medium text-slate-900">
                            {row.category_name}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums">
                            {row.listed_books}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums">
                            {row.sold_books}
                          </td>
                          <td className="py-3 text-right font-mono tabular-nums font-semibold text-emerald-900">
                            {formatINR(row.revenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="text-lg font-semibold text-slate-900">Administrator Audit Log</h2>
                <div className="mt-4 divide-y divide-slate-100">
                  {reports.auditLogs.map((log) => (
                    <div key={log.id} className="py-3 flex flex-wrap justify-between gap-2 text-xs">
                      <div>
                        <span className="font-mono font-semibold text-slate-900">{log.action}</span>
                        <span className="mx-2 text-slate-300">·</span>
                        <span className="text-slate-700">{log.details}</span>
                      </div>
                      <span className="font-mono text-slate-400">
                        @{log.admin_username} · {new Date(log.created_at + 'Z').toLocaleString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'profile' && <ProfileSettingsPanel />}
        </div>
      </div>

      {/* Reject Book Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 px-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">
              Reject "{rejectTarget.title}"
            </h3>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Explain why (e.g. blurry cover photo, selling price exceeds MRP)..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!rejectReason.trim()}
                onClick={() => handleBookDecision(rejectTarget.id, 'reject', rejectReason.trim())}
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-sm font-medium disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settle Seller Payout Modal */}
      {settleTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 px-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSettlePayout}
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-semibold text-slate-900">
              Settle Payout to {settleTarget.seller_name}
            </h3>
            <p className="text-sm text-slate-600">
              Net payable: <strong className="font-mono">{formatINR(settleTarget.net_payable)}</strong>{' '}
              for "{settleTarget.book_title}".
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Bank / UPI Payout Reference Number
              </label>
              <input
                type="text"
                required
                minLength={4}
                value={settleRef}
                onChange={(e) => setSettleRef(e.target.value)}
                placeholder="e.g. IMPS-99104281"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium"
              >
                Confirm Settlement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
