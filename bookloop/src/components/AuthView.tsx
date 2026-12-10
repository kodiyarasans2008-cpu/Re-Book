import { useState, type FormEvent } from 'react';
import { ShieldCheck, Truck, UserCheck, BookOpen, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiFetch, type AuthUser } from '../lib/api';
import { PasswordInput } from './PasswordInput';

interface AuthViewProps {
  initialMode?: 'signin' | 'register' | 'delivery' | 'admin-setup';
  onSuccess: (user: AuthUser) => void;
  onCancel?: () => void;
}

export function AuthView({ initialMode = 'signin', onSuccess, onCancel }: AuthViewProps) {
  const { needsAdminSetup, requiresSetupPasscode, loginWithToken } = useAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'signin' | 'register' | 'delivery' | 'admin-setup'>(
    initialMode === 'admin-setup' && !needsAdminSetup ? 'signin' : initialMode
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingNotice, setPendingNotice] = useState('');

  // Sign In state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Public Register state (Buyer / Seller)
  const [regRole, setRegRole] = useState<'buyer' | 'seller'>('buyer');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regState, setRegState] = useState('');
  const [regPincode, setRegPincode] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');

  // Delivery Partner Portal state (Sign In or Apply for Admin Approval)
  const [dpAction, setDpAction] = useState<'signin' | 'apply'>('signin');
  const [dpUsername, setDpUsername] = useState('');
  const [dpEmail, setDpEmail] = useState('');
  const [dpFullName, setDpFullName] = useState('');
  const [dpPhone, setDpPhone] = useState('');
  const [dpVehicle, setDpVehicle] = useState('Two-Wheeler');
  const [dpLicense, setDpLicense] = useState('');
  const [dpArea, setDpArea] = useState('');
  const [dpPassword, setDpPassword] = useState('');
  const [dpConfirmPassword, setDpConfirmPassword] = useState('');

  // Admin First-Run Setup state
  const [admUsername, setAdmUsername] = useState('');
  const [admEmail, setAdmEmail] = useState('');
  const [admFullName, setAdmFullName] = useState('');
  const [admPhone, setAdmPhone] = useState('');
  const [admPasscode, setAdmPasscode] = useState('');
  const [admPassword, setAdmPassword] = useState('');
  const [admConfirmPassword, setAdmConfirmPassword] = useState('');

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setPendingNotice('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser; profile: Record<string, any> }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ identifier: loginIdentifier, password: loginPassword }),
        }
      );
      loginWithToken(res.token, res.user, res.profile);
      showToast(`Signed in as ${res.user.fullName}`, 'success');
      onSuccess(res.user);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PENDING_ADMIN_APPROVAL') {
        setPendingNotice(err.message);
      } else {
        setErrorMsg((err as Error).message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setPendingNotice('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser; profile: Record<string, any> }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            role: regRole,
            username: regUsername,
            email: regEmail,
            fullName: regFullName,
            phone: regPhone,
            address: regAddress,
            city: regCity,
            state: regState,
            pincode: regPincode,
            password: regPassword,
            confirmPassword: regConfirmPassword,
          }),
        }
      );
      loginWithToken(res.token, res.user, res.profile);
      showToast(`Welcome to ReBook, ${res.user.fullName}!`, 'success');
      onSuccess(res.user);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeliverySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setPendingNotice('');
    setSubmitting(true);
    try {
      if (dpAction === 'signin') {
        const res = await apiFetch<{ token: string; user: AuthUser; profile: Record<string, any> }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ identifier: dpUsername, password: dpPassword }),
          }
        );
        if (res.user.role !== 'delivery') {
          setErrorMsg('This portal is for Delivery Partners. Use the standard Sign In tab.');
          setSubmitting(false);
          return;
        }
        loginWithToken(res.token, res.user, res.profile);
        showToast(`Signed in to Delivery Console`, 'success');
        onSuccess(res.user);
      } else {
        const res = await apiFetch<{ pendingApproval: boolean; message: string }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify({
              role: 'delivery',
              username: dpUsername,
              email: dpEmail,
              fullName: dpFullName,
              phone: dpPhone,
              vehicleType: dpVehicle,
              licenseNumber: dpLicense,
              serviceArea: dpArea,
              password: dpPassword,
              confirmPassword: dpConfirmPassword,
            }),
          }
        );
        setPendingNotice(res.message);
        showToast('Delivery partner application sent to Administrator.', 'success');
        setDpAction('signin');
        setDpPassword('');
        setDpConfirmPassword('');
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PENDING_ADMIN_APPROVAL') {
        setPendingNotice(err.message);
      } else {
        setErrorMsg((err as Error).message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSetup = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setPendingNotice('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser; profile: Record<string, any> }>(
        '/api/auth/admin-setup',
        {
          method: 'POST',
          body: JSON.stringify({
            username: admUsername,
            email: admEmail,
            fullName: admFullName,
            phone: admPhone,
            setupPasscode: admPasscode,
            password: admPassword,
            confirmPassword: admConfirmPassword,
          }),
        }
      );
      loginWithToken(res.token, res.user, res.profile);
      showToast('Administrator account created and signed in.', 'success');
      onSuccess(res.user);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoSession = async (role: 'buyer' | 'seller' | 'delivery') => {
    setErrorMsg('');
    setPendingNotice('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser; profile: Record<string, any> }>(
        '/api/auth/demo-session',
        {
          method: 'POST',
          body: JSON.stringify({ role }),
        }
      );
      loginWithToken(res.token, res.user, res.profile);
      showToast(`Exploring as ${res.user.fullName}`, 'info');
      onSuccess(res.user);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900">
              Account Access
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Sign in or create an account to buy, sell, or deliver books on ReBook.
            </p>
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="text-sm font-medium text-slate-600 hover:text-slate-900 underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              Back to Marketplace
            </button>
          )}
        </div>

        {/* Mode Segmented Tabs */}
        <div className="mt-6 flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrorMsg('');
            }}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'signin'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg('');
            }}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'register'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Buyer & Seller Sign Up
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('delivery');
              setErrorMsg('');
            }}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'delivery'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Delivery Partner Portal
          </button>
          {needsAdminSetup && (
            <button
              type="button"
              onClick={() => {
                setMode('admin-setup');
                setErrorMsg('');
              }}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'admin-setup'
                  ? 'bg-emerald-800 text-white shadow-sm'
                  : 'text-emerald-900 hover:bg-emerald-50'
              }`}
            >
              Initial Admin Setup
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
            {errorMsg}
          </div>
        )}

        {pendingNotice && (
          <div className="mt-5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3.5 text-sm text-amber-950 flex items-start gap-3">
            <Clock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Awaiting Administrator Approval</p>
              <p className="mt-0.5 text-amber-900">{pendingNotice}</p>
            </div>
          </div>
        )}

        {mode === 'signin' && (
          <form onSubmit={handleSignIn} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-identifier" className="block text-sm font-medium text-slate-800 mb-1.5">
                Username or Email
              </label>
              <input
                id="login-identifier"
                type="text"
                required
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                placeholder="Enter username or email address"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <PasswordInput
              id="login-password"
              label="Password"
              required
              value={loginPassword}
              onChange={(e) => setLoginPassword(e.target.value)}
              placeholder="Enter your password"
            />

            <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {submitting ? 'Signing In...' : 'Sign In'}
              </button>
              <span className="text-xs text-slate-500">
                Works for Buyer, Seller, Approved Delivery Partner, and Administrator accounts.
              </span>
            </div>
          </form>
        )}

        {mode === 'register' && (
          <form onSubmit={handleRegister} className="mt-6 space-y-4">
            <div>
              <span className="block text-sm font-medium text-slate-800 mb-2">
                I want to join as
              </span>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRegRole('buyer')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-sm font-medium transition-colors ${
                    regRole === 'buyer'
                      ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Buyer</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRegRole('seller')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-sm font-medium transition-colors ${
                    regRole === 'seller'
                      ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                      : 'border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  <span>Seller</span>
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="reg-fullname" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Full Name
                </label>
                <input
                  id="reg-fullname"
                  type="text"
                  required
                  value={regFullName}
                  onChange={(e) => setRegFullName(e.target.value)}
                  placeholder="e.g. Priya Sharma"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="reg-username" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Username
                </label>
                <input
                  id="reg-username"
                  type="text"
                  required
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="priya_reads"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="reg-email" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Email Address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="priya@example.com"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="reg-phone" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Mobile Number
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-address" className="block text-sm font-medium text-slate-800 mb-1.5">
                {regRole === 'seller' ? 'Book Pickup Address (Required)' : 'Default Delivery Address'}
              </label>
              <input
                id="reg-address"
                type="text"
                required={regRole === 'seller'}
                value={regAddress}
                onChange={(e) => setRegAddress(e.target.value)}
                placeholder="House / Street / Landmark"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="reg-city" className="block text-sm font-medium text-slate-800 mb-1.5">
                  City
                </label>
                <input
                  id="reg-city"
                  type="text"
                  value={regCity}
                  onChange={(e) => setRegCity(e.target.value)}
                  placeholder="Chennai"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="reg-state" className="block text-sm font-medium text-slate-800 mb-1.5">
                  State
                </label>
                <input
                  id="reg-state"
                  type="text"
                  value={regState}
                  onChange={(e) => setRegState(e.target.value)}
                  placeholder="Tamil Nadu"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="reg-pincode" className="block text-sm font-medium text-slate-800 mb-1.5">
                  PIN Code
                </label>
                <input
                  id="reg-pincode"
                  type="text"
                  value={regPincode}
                  onChange={(e) => setRegPincode(e.target.value)}
                  placeholder="600001"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <PasswordInput
                id="reg-password"
                label="Password"
                required
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                placeholder="Min 8 chars, letters + numbers"
              />
              <PasswordInput
                id="reg-confirm"
                label="Confirm Password"
                required
                value={regConfirmPassword}
                onChange={(e) => setRegConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {submitting ? 'Creating Account...' : `Create ${regRole === 'seller' ? 'Seller' : 'Buyer'} Account`}
            </button>
          </form>
        )}

        {mode === 'delivery' && (
          <div className="mt-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <Truck className="w-5 h-5 text-emerald-800" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Delivery Partner Portal
                  </h2>
                  <p className="text-xs text-slate-600">
                    New delivery partners apply here and require Administrator approval before signing in.
                  </p>
                </div>
              </div>
              <div className="flex gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setDpAction('signin');
                    setErrorMsg('');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    dpAction === 'signin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Delivery Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDpAction('apply');
                    setErrorMsg('');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    dpAction === 'apply' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Apply for Approval
                </button>
              </div>
            </div>

            <form onSubmit={handleDeliverySubmit} className="mt-5 space-y-4">
              {dpAction === 'signin' ? (
                <>
                  <div>
                    <label htmlFor="dp-login-id" className="block text-sm font-medium text-slate-800 mb-1.5">
                      Courier Username or Email
                    </label>
                    <input
                      id="dp-login-id"
                      type="text"
                      required
                      value={dpUsername}
                      onChange={(e) => setDpUsername(e.target.value)}
                      placeholder="Enter your delivery partner username or email"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                  <PasswordInput
                    id="dp-login-pw"
                    label="Password"
                    required
                    value={dpPassword}
                    onChange={(e) => setDpPassword(e.target.value)}
                    placeholder="Enter your password"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium transition-colors disabled:opacity-60"
                  >
                    {submitting ? 'Verifying...' : 'Sign In as Delivery Partner'}
                  </button>
                </>
              ) : (
                <>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="dp-fullname" className="block text-sm font-medium text-slate-800 mb-1.5">
                        Full Name
                      </label>
                      <input
                        id="dp-fullname"
                        type="text"
                        required
                        value={dpFullName}
                        onChange={(e) => setDpFullName(e.target.value)}
                        placeholder="e.g. Rohan Verma"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="dp-username" className="block text-sm font-medium text-slate-800 mb-1.5">
                        Username
                      </label>
                      <input
                        id="dp-username"
                        type="text"
                        required
                        value={dpUsername}
                        onChange={(e) => setDpUsername(e.target.value)}
                        placeholder="rohan_courier"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="dp-email" className="block text-sm font-medium text-slate-800 mb-1.5">
                        Email Address
                      </label>
                      <input
                        id="dp-email"
                        type="email"
                        required
                        value={dpEmail}
                        onChange={(e) => setDpEmail(e.target.value)}
                        placeholder="rohan@example.com"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="dp-phone" className="block text-sm font-medium text-slate-800 mb-1.5">
                        Mobile Number
                      </label>
                      <input
                        id="dp-phone"
                        type="tel"
                        required
                        value={dpPhone}
                        onChange={(e) => setDpPhone(e.target.value)}
                        placeholder="9876543210"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="dp-vehicle" className="block text-sm font-medium text-slate-800 mb-1.5">
                        Vehicle Type
                      </label>
                      <select
                        id="dp-vehicle"
                        value={dpVehicle}
                        onChange={(e) => setDpVehicle(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                      >
                        <option value="Two-Wheeler">Two-Wheeler / Scooter</option>
                        <option value="Electric Scooter">Electric Scooter</option>
                        <option value="Bicycle">Bicycle</option>
                        <option value="Four-Wheeler Van">Four-Wheeler Van</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="dp-license" className="block text-sm font-medium text-slate-800 mb-1.5">
                        Driving License / Gov ID Number
                      </label>
                      <input
                        id="dp-license"
                        type="text"
                        required
                        value={dpLicense}
                        onChange={(e) => setDpLicense(e.target.value)}
                        placeholder="TN-09-DL-2026001"
                        className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="dp-area" className="block text-sm font-medium text-slate-800 mb-1.5">
                      Preferred Service Area / Zone
                    </label>
                    <input
                      id="dp-area"
                      type="text"
                      required
                      value={dpArea}
                      onChange={(e) => setDpArea(e.target.value)}
                      placeholder="e.g. South Chennai / University Campus"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <PasswordInput
                      id="dp-pw"
                      label="Password"
                      required
                      value={dpPassword}
                      onChange={(e) => setDpPassword(e.target.value)}
                      placeholder="Min 8 chars, letters + numbers"
                    />
                    <PasswordInput
                      id="dp-confirm-pw"
                      label="Confirm Password"
                      required
                      value={dpConfirmPassword}
                      onChange={(e) => setDpConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium transition-colors disabled:opacity-60"
                  >
                    {submitting ? 'Submitting...' : 'Submit Application for Admin Approval'}
                  </button>
                </>
              )}
            </form>
          </div>
        )}

        {mode === 'admin-setup' && needsAdminSetup && (
          <form onSubmit={handleAdminSetup} className="mt-6 space-y-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-800 shrink-0 mt-0.5" />
              <div className="text-sm text-emerald-950">
                <p className="font-semibold">Initial Administrator Claim</p>
                <p className="mt-0.5 text-emerald-900">
                  No administrator exists yet. Complete this one-time setup to manage book approvals, delivery partner approvals, and settlements. This route locks permanently once claimed.
                </p>
              </div>
            </div>

            {requiresSetupPasscode && (
              <PasswordInput
                id="adm-passcode"
                label="Server Setup Passcode"
                required
                value={admPasscode}
                onChange={(e) => setAdmPasscode(e.target.value)}
                placeholder="Enter ADMIN_SETUP_PASSCODE"
              />
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="adm-fullname" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Administrator Full Name
                </label>
                <input
                  id="adm-fullname"
                  type="text"
                  required
                  value={admFullName}
                  onChange={(e) => setAdmFullName(e.target.value)}
                  placeholder="ReBook Admin"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="adm-username" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Admin Username
                </label>
                <input
                  id="adm-username"
                  type="text"
                  required
                  value={admUsername}
                  onChange={(e) => setAdmUsername(e.target.value)}
                  placeholder="bookloop_admin"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="adm-email" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Admin Email
                </label>
                <input
                  id="adm-email"
                  type="email"
                  required
                  value={admEmail}
                  onChange={(e) => setAdmEmail(e.target.value)}
                  placeholder="admin@bookloop.local"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="adm-phone" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Contact Number
                </label>
                <input
                  id="adm-phone"
                  type="tel"
                  value={admPhone}
                  onChange={(e) => setAdmPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <PasswordInput
                id="adm-pw"
                label="Admin Password"
                required
                value={admPassword}
                onChange={(e) => setAdmPassword(e.target.value)}
                placeholder="Min 8 chars, letters + numbers"
              />
              <PasswordInput
                id="adm-confirm-pw"
                label="Confirm Admin Password"
                required
                value={admConfirmPassword}
                onChange={(e) => setAdmConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-2.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-medium transition-colors disabled:opacity-60"
            >
              {submitting ? 'Configuring Admin...' : 'Claim Administrator Account'}
            </button>
          </form>
        )}

        {/* Non-admin Demo Account Switcher */}
        <div className="mt-8 pt-6 border-t border-slate-200">
          <p className="text-xs font-medium text-slate-500">
            Explore Demo Accounts (sample marketplace data — non-admin roles only)
          </p>
          <div className="mt-3 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDemoSession('buyer')}
              className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-xs font-medium text-slate-800 transition-colors"
            >
              Explore Demo Buyer
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDemoSession('seller')}
              className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-xs font-medium text-slate-800 transition-colors"
            >
              Explore Demo Seller
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleDemoSession('delivery')}
              className="px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-xs font-medium text-slate-800 transition-colors"
            >
              Explore Demo Delivery Partner
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
