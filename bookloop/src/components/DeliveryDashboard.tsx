import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  IndianRupee,
  MapPin,
  Phone,
  QrCode,
  Truck,
  User,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, formatINR } from '../lib/api';
import { BookImage } from './BookImage';
import { ProfileSettingsPanel } from './ProfileSettingsPanel';

type DeliveryTab = 'active' | 'completed' | 'payments' | 'profile';

export function DeliveryDashboard() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<DeliveryTab>('active');
  const [deliveries, setDeliveries] = useState<Array<any>>([]);
  const [payments, setPayments] = useState<Array<any>>([]);
  const [loading, setLoading] = useState(true);

  // Reason modal for reject/fail/reschedule
  const [reasonModal, setReasonModal] = useState<{
    orderId: number;
    orderNumber: string;
    targetStatus: string;
  } | null>(null);
  const [reasonText, setReasonText] = useState('');

  // Payment Collection & Delivery Completion Modal
  const [collectModal, setCollectModal] = useState<any | null>(null);
  const [payMethod, setPayMethod] = useState<'cod' | 'upi_on_delivery'>('cod');
  const [qrData, setQrData] = useState<{
    qrDataUrl: string;
    upiId: string;
    upiName: string;
    amount: number;
  } | null>(null);
  const [utrRef, setUtrRef] = useState('');
  const [upiVerified, setUpiVerified] = useState(false);
  const [payNotes, setPayNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [delRes, payRes] = await Promise.all([
        apiFetch<{ deliveries: Array<any> }>('/api/delivery/orders'),
        apiFetch<{ payments: Array<any> }>('/api/delivery/payments'),
      ]);
      setDeliveries(delRes.deliveries);
      setPayments(payRes.payments);
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateStatus = async (orderId: number, status: string, note = '') => {
    setSubmitting(true);
    try {
      await apiFetch(`/api/delivery/orders/${orderId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status, note }),
      });
      showToast(`Status updated to ${status}.`, 'success');
      setReasonModal(null);
      setReasonText('');
      await loadData();
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openCollectModal = async (delivery: any) => {
    setCollectModal(delivery);
    setPayMethod(delivery.payment_method === 'upi_on_delivery' ? 'upi_on_delivery' : 'cod');
    setUtrRef('');
    setUpiVerified(false);
    setPayNotes('');
    setQrData(null);
    try {
      const qr = await apiFetch<any>(`/api/delivery/orders/${delivery.order_id}/upi-qr`);
      setQrData(qr);
    } catch {
      // QR can also load when switching tab
    }
  };

  const handleCompleteDelivery = async (e: FormEvent) => {
    e.preventDefault();
    if (!collectModal) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/delivery/orders/${collectModal.order_id}/collect-and-deliver`, {
        method: 'POST',
        body: JSON.stringify({
          paymentMethod: payMethod,
          transactionRef: utrRef,
          upiVerified,
          notes: payNotes,
        }),
      });
      showToast(`Order ${collectModal.order_number} delivered & payment recorded!`, 'success');
      setCollectModal(null);
      await loadData();
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const activeDeliveries = deliveries.filter(
    (d) =>
      d.delivery_status !== 'Delivered' &&
      d.delivery_status !== 'Return to Seller' &&
      d.order_status !== 'Cancelled'
  );
  const completedDeliveries = deliveries.filter(
    (d) =>
      d.delivery_status === 'Delivered' ||
      d.delivery_status === 'Return to Seller' ||
      d.order_status === 'Cancelled'
  );

  const navItems: Array<{ id: DeliveryTab; label: string; icon: any; count?: number }> = [
    { id: 'active', label: 'Assigned Deliveries', icon: Truck, count: activeDeliveries.length },
    { id: 'completed', label: 'Completed History', icon: CheckCircle2, count: completedDeliveries.length },
    { id: 'payments', label: 'Collected Payments', icon: IndianRupee, count: payments.length },
    { id: 'profile', label: 'Courier Profile', icon: User },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col lg:flex-row gap-8">
        <aside className="lg:w-64 shrink-0">
          <div className="bg-white border border-slate-200 rounded-xl p-4 sticky top-24">
            <div className="pb-3 mb-3 border-b border-slate-100">
              <p className="text-xs font-medium text-slate-500">Delivery Console</p>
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

        <div className="flex-1 min-w-0">
          {tab === 'active' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">Assigned Deliveries</h2>
                <p className="text-sm text-slate-600 mt-1">
                  Manage pickup from sellers, doorstep delivery, and Cash or GPay/UPI collection.
                </p>
              </div>

              {loading ? (
                <p className="py-10 text-center text-sm text-slate-500">Loading assignments...</p>
              ) : activeDeliveries.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">
                  No active delivery assignments right now. New orders assigned by Admin will appear here.
                </p>
              ) : (
                <div className="space-y-5">
                  {activeDeliveries.map((d) => (
                    <div
                      key={d.id}
                      className="border border-slate-200 rounded-xl p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div>
                          <span className="font-mono text-sm font-semibold text-slate-900">
                            {d.order_number}
                          </span>
                          <span className="mx-2 text-slate-300">·</span>
                          <span className="text-xs font-medium text-emerald-800">
                            {d.delivery_status}
                          </span>
                        </div>
                        <div className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                          Collect {formatINR(d.total_amount)} ({d.payment_method === 'cod' ? 'COD' : 'GPay / UPI'})
                        </div>
                      </div>

                      <div className="grid md:grid-cols-2 gap-4 text-xs">
                        {/* Seller Pickup */}
                        <div className="bg-slate-50 rounded-lg p-3.5 space-y-1.5">
                          <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-emerald-800" />
                            <span>Pickup from Seller</span>
                          </p>
                          {d.items.map((it: any) => (
                            <div key={it.id} className="pt-1 border-t border-slate-200/60 first:border-0">
                              <p className="font-medium text-slate-900">{it.book_title}</p>
                              <p className="text-slate-600">
                                {it.seller_name} ·{' '}
                                <span className="inline-flex items-center gap-1 font-mono">
                                  <Phone className="w-3 h-3" /> {it.seller_phone}
                                </span>
                              </p>
                              <p className="text-slate-600">
                                {it.seller_pickup_address}, {it.seller_city}, {it.seller_state} {it.seller_pincode}
                              </p>
                            </div>
                          ))}
                        </div>

                        {/* Buyer Delivery */}
                        <div className="bg-emerald-50/50 rounded-lg p-3.5 space-y-1.5">
                          <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-emerald-800" />
                            <span>Deliver to Buyer</span>
                          </p>
                          <p className="font-medium text-slate-900">
                            {d.recipient_name} ·{' '}
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Phone className="w-3 h-3" /> {d.buyer_phone}
                            </span>
                          </p>
                          <p className="text-slate-700">
                            {d.delivery_address}, {d.city}, {d.district}, {d.state} - {d.pincode}
                          </p>
                          {d.pickup_instructions && (
                            <p className="text-slate-600 italic">Note: {d.pickup_instructions}</p>
                          )}
                        </div>
                      </div>

                      {/* Workflow Action Controls */}
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        {d.delivery_status === 'Assigned' && (
                          <>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => updateStatus(d.order_id, 'Accepted', 'Courier accepted assignment')}
                              className="px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium"
                            >
                              Accept Assignment
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReasonModal({
                                  orderId: d.order_id,
                                  orderNumber: d.order_number,
                                  targetStatus: 'Assignment Rejected',
                                })
                              }
                              className="px-4 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium"
                            >
                              Reject Assignment
                            </button>
                          </>
                        )}

                        {d.delivery_status === 'Accepted' && (
                          <>
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() =>
                                updateStatus(d.order_id, 'Pickup Completed', 'Book collected from seller')
                              }
                              className="px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium"
                            >
                              Confirm Book Pickup
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReasonModal({
                                  orderId: d.order_id,
                                  orderNumber: d.order_number,
                                  targetStatus: 'Pickup Failed',
                                })
                              }
                              className="px-4 py-2 rounded-lg border border-amber-300 text-amber-900 hover:bg-amber-50 text-xs font-medium"
                            >
                              Report Pickup Failed
                            </button>
                          </>
                        )}

                        {d.delivery_status === 'Pickup Completed' && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() =>
                              updateStatus(d.order_id, 'Out for Delivery', 'En route to buyer')
                            }
                            className="px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium"
                          >
                            Start Out for Delivery
                          </button>
                        )}

                        {(d.delivery_status === 'Out for Delivery' ||
                          d.delivery_status === 'Delivery Rescheduled') && (
                          <>
                            <button
                              type="button"
                              onClick={() => openCollectModal(d)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-medium"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>Collect Payment & Mark Delivered</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReasonModal({
                                  orderId: d.order_id,
                                  orderNumber: d.order_number,
                                  targetStatus: 'Delivery Rescheduled',
                                })
                              }
                              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 text-xs font-medium"
                            >
                              Customer Unavailable / Reschedule
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReasonModal({
                                  orderId: d.order_id,
                                  orderNumber: d.order_number,
                                  targetStatus: 'Delivery Failed',
                                })
                              }
                              className="px-3.5 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium"
                            >
                              Report Delivery Failed
                            </button>
                          </>
                        )}

                        {(d.delivery_status === 'Delivery Failed' ||
                          d.delivery_status === 'Pickup Failed') && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                updateStatus(
                                  d.order_id,
                                  d.delivery_status === 'Pickup Failed' ? 'Accepted' : 'Delivery Rescheduled',
                                  'Retrying delivery'
                                )
                              }
                              className="px-3.5 py-2 rounded-lg bg-emerald-800 text-white text-xs font-medium"
                            >
                              Retry / Reschedule
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReasonModal({
                                  orderId: d.order_id,
                                  orderNumber: d.order_number,
                                  targetStatus: 'Return to Seller',
                                })
                              }
                              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-800 text-xs font-medium"
                            >
                              Return to Seller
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

          {tab === 'completed' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-xl font-semibold text-slate-900">Completed Deliveries</h2>
              {completedDeliveries.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No completed deliveries yet.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-slate-100">
                  {completedDeliveries.map((d) => (
                    <div key={d.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <BookImage
                          src={d.items?.[0]?.primary_image}
                          alt={d.order_number}
                          className="w-12 h-16 rounded object-cover border border-slate-200"
                        />
                        <div>
                          <p className="font-mono text-sm font-semibold text-slate-900">
                            {d.order_number} · {d.delivery_status}
                          </p>
                          <p className="text-xs text-slate-600">
                            Delivered to {d.recipient_name} ({d.city})
                          </p>
                          {d.delivered_at && (
                            <p className="text-xs font-mono text-slate-400">
                              {new Date(d.delivered_at + 'Z').toLocaleString('en-IN')}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-mono tabular-nums font-semibold text-emerald-900">
                          {formatINR(d.total_amount)}
                        </p>
                        <p className="text-xs text-slate-600">{d.payment_status}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'payments' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-xl font-semibold text-slate-900">Collected Payment Records</h2>
              {payments.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No payments collected yet.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 pr-4">Order</th>
                        <th className="py-2.5 pr-4">Buyer</th>
                        <th className="py-2.5 pr-4">Method</th>
                        <th className="py-2.5 pr-4 text-right">Amount</th>
                        <th className="py-2.5 pr-4">Status</th>
                        <th className="py-2.5">Transaction Ref</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 pr-4 font-mono text-xs">{p.order_number}</td>
                          <td className="py-3 pr-4">{p.recipient_name}</td>
                          <td className="py-3 pr-4 text-xs">
                            {p.payment_method === 'cod' ? 'Cash on Delivery' : 'GPay / UPI'}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold">
                            {formatINR(p.total_amount)}
                          </td>
                          <td className="py-3 pr-4 text-xs font-medium text-emerald-800">
                            {p.payment_status}
                          </td>
                          <td className="py-3 font-mono text-xs text-slate-600">
                            {p.transaction_ref || 'Cash'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'profile' && <ProfileSettingsPanel />}
        </div>
      </div>

      {/* Reason Modal */}
      {reasonModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 px-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900">
                {reasonModal.targetStatus} — {reasonModal.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setReasonModal(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reason / Field Note (Required)
              </label>
              <textarea
                rows={3}
                required
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder="e.g. Customer unreachable after 2 calls / Rescheduled for tomorrow 5 PM"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReasonModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || !reasonText.trim()}
                onClick={() =>
                  updateStatus(reasonModal.orderId, reasonModal.targetStatus, reasonText.trim())
                }
                className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-sm font-medium disabled:opacity-50"
              >
                Save Status
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Doorstep Payment Collection & Delivery Completion Modal */}
      {collectModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 px-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCompleteDelivery}
            className="w-full max-w-lg bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xl my-8"
          >
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-lg font-semibold text-slate-900">
                Collect Payment & Complete Delivery ({collectModal.order_number})
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Collect exact total{' '}
                <strong className="font-mono text-emerald-900">
                  {formatINR(collectModal.total_amount)}
                </strong>{' '}
                from {collectModal.recipient_name}.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPayMethod('cod')}
                className={`py-2.5 px-3 rounded-lg border text-xs font-medium ${
                  payMethod === 'cod'
                    ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                    : 'border-slate-200 text-slate-700'
                }`}
              >
                Cash on Delivery
              </button>
              <button
                type="button"
                onClick={() => setPayMethod('upi_on_delivery')}
                className={`py-2.5 px-3 rounded-lg border text-xs font-medium ${
                  payMethod === 'upi_on_delivery'
                    ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                    : 'border-slate-200 text-slate-700'
                }`}
              >
                GPay / UPI QR at Delivery
              </button>
            </div>

            {payMethod === 'upi_on_delivery' && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex flex-col items-center text-center">
                  {qrData ? (
                    <>
                      <img
                        src={qrData.qrDataUrl}
                        alt="ReBook Authorized UPI QR Code"
                        className="w-48 h-48 rounded-lg border border-slate-200 bg-white p-2"
                      />
                      <p className="mt-2 text-xs font-medium text-slate-900">
                        {qrData.upiName} · <span className="font-mono">{qrData.upiId}</span>
                      </p>
                      <p className="text-xs font-mono text-emerald-900 font-semibold">
                        Amount: {formatINR(qrData.amount)}
                      </p>
                    </>
                  ) : (
                    <p className="py-8 text-xs text-slate-500">Generating authorized ReBook UPI QR...</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-800 mb-1">
                    UPI Transaction Reference / UTR Number (Required)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={utrRef}
                    onChange={(e) => setUtrRef(e.target.value)}
                    placeholder="e.g. 432819045612"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={upiVerified}
                    onChange={(e) => setUpiVerified(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-emerald-800"
                  />
                  <span>
                    I verified the incoming payment of{' '}
                    <strong>{formatINR(collectModal.total_amount)}</strong> directly in the
                    authorized ReBook receiving account (not just a screenshot).
                  </span>
                </label>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Delivery Notes (Optional)
              </label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="Handed over directly to buyer"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCollectModal(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium disabled:opacity-50"
              >
                {submitting ? 'Confirming...' : 'Confirm Payment & Deliver'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
