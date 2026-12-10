import { useEffect, useState, type FormEvent } from 'react';
import { Bell, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiFetch, type AuthUser } from '../lib/api';
import { PasswordInput } from './PasswordInput';

export function ProfileSettingsPanel() {
  const { user, profile, refreshAuth, refreshNotifications } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [pincode, setPincode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [vehicleType, setVehicleType] = useState('Two-Wheeler');
  const [serviceArea, setServiceArea] = useState('');
  const [isAvailable, setIsAvailable] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const [notifications, setNotifications] = useState<Array<any>>([]);

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName || '');
    setEmail(user.email || '');
    setPhone(user.phone || '');
    if (user.role === 'buyer') {
      setAddress(profile?.default_address || '');
      setCity(profile?.city || '');
      setDistrict(profile?.district || '');
      setStateVal(profile?.state || '');
      setPincode(profile?.pincode || '');
    } else if (user.role === 'seller') {
      setAddress(profile?.pickup_address || '');
      setCity(profile?.city || '');
      setDistrict(profile?.district || '');
      setStateVal(profile?.state || '');
      setPincode(profile?.pincode || '');
      setUpiId(profile?.upi_id || '');
    } else if (user.role === 'delivery') {
      setVehicleType(profile?.vehicle_type || 'Two-Wheeler');
      setServiceArea(profile?.service_area || '');
      setIsAvailable(profile?.is_available !== 0);
    }
  }, [user, profile]);

  const loadNotifications = async () => {
    try {
      const data = await apiFetch<{ notifications: Array<any> }>('/api/auth/notifications');
      setNotifications(data.notifications || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          email,
          phone,
          defaultAddress: address,
          pickupAddress: address,
          city,
          district,
          state: stateVal,
          pincode,
          upiId,
          vehicleType,
          serviceArea,
          isAvailable,
        }),
      });
      await refreshAuth();
      showToast('Profile details saved.', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPw(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated.', 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setSavingPw(false);
    }
  };

  const markAllRead = async () => {
    await apiFetch('/api/auth/notifications/read', { method: 'POST', body: JSON.stringify({}) });
    await loadNotifications();
    await refreshNotifications();
  };

  if (!user) return null;

  return (
    <div className="space-y-8">
      <div className="grid lg:grid-cols-2 gap-8">
        {/* Profile Form */}
        <form
          onSubmit={handleSaveProfile}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-lg font-semibold text-slate-900">Account Profile</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Signed in as @{user.username} · {user.role.toUpperCase()}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prof-name" className="block text-sm font-medium text-slate-800 mb-1">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-sm font-medium text-slate-800 mb-1">
                Contact Number
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="prof-email" className="block text-sm font-medium text-slate-800 mb-1">
              Email Address
            </label>
            <input
              id="prof-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          {(user.role === 'buyer' || user.role === 'seller') && (
            <>
              <div>
                <label htmlFor="prof-addr" className="block text-sm font-medium text-slate-800 mb-1">
                  {user.role === 'seller' ? 'Book Pickup Address' : 'Default Delivery Address'}
                </label>
                <input
                  id="prof-addr"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  placeholder="City"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="District"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="State"
                  value={stateVal}
                  onChange={(e) => setStateVal(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="PIN"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              {user.role === 'seller' && (
                <div>
                  <label htmlFor="prof-upi" className="block text-sm font-medium text-slate-800 mb-1">
                    Seller Settlement UPI ID (for payouts)
                  </label>
                  <input
                    id="prof-upi"
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="name@bank"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              )}
            </>
          )}

          {user.role === 'delivery' && (
            <div className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1">Vehicle Type</label>
                  <input
                    type="text"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-800 mb-1">Service Area</label>
                  <input
                    type="text"
                    value={serviceArea}
                    onChange={(e) => setServiceArea(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAvailable}
                  onChange={(e) => setIsAvailable(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
                />
                <span>Available to receive new delivery assignments</span>
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium transition-colors disabled:opacity-60"
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>

        {/* Password Change */}
        <form
          onSubmit={handleChangePassword}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-lg font-semibold text-slate-900">Security & Password</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Update your password anytime using the show/hide controls.
            </p>
          </div>
          {!user.isDemo && (
            <PasswordInput
              id="cp-current"
              label="Current Password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
            />
          )}
          <PasswordInput
            id="cp-new"
            label="New Password"
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Min 8 chars, letters + numbers"
          />
          <PasswordInput
            id="cp-confirm"
            label="Confirm New Password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter new password"
          />
          <button
            type="submit"
            disabled={savingPw}
            className="px-5 py-2.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-medium transition-colors disabled:opacity-60"
          >
            {savingPw ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>

      {/* Notifications Inbox */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-emerald-800" />
            <h2 className="text-lg font-semibold text-slate-900">Notifications</h2>
          </div>
          {notifications.some((n) => !n.is_read) && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:underline"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>
        {notifications.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">No notifications yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`py-3.5 flex items-start justify-between gap-4 ${
                  n.is_read ? 'opacity-75' : ''
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  <p className="text-sm text-slate-600 mt-0.5">{n.message}</p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                  {new Date(n.created_at + 'Z').toLocaleDateString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
