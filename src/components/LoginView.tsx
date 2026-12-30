import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  KeyRound,
  Link2,
  LogOut,
  Mail,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth, type AccessDeniedReason } from './AuthContext';
import { firebaseConfig } from '../lib/firebase';
import {
  buildPortalUrl,
  PORTAL_DEFINITIONS,
  PORTAL_LIST,
  type PortalKey,
} from '../lib/portals';
import { Button } from './ui/Primitives';

export function LoginView({
  selectedPortal,
  requestedStudentId,
  requestedInvoiceId,
  onSelectPortal,
}: {
  selectedPortal: PortalKey | null;
  requestedStudentId?: string | null;
  requestedInvoiceId?: string | null;
  onSelectPortal: (portal: PortalKey | null) => void;
}) {
  const {
    signInWithGoogle,
    signInWithEmail,
    requestPasswordReset,
    authError,
    clearAuthError,
    connectionStatus,
  } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setResetNotice(null);
    setResetError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  const handleEmailSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setResetNotice(null);
    setResetError(null);
    setSigningIn(true);
    try {
      await signInWithEmail(emailInput, passwordInput);
    } finally {
      setSigningIn(false);
    }
  };

  const handleForgotPassword = async () => {
    clearAuthError();
    setResetNotice(null);
    setResetError(null);
    setSigningIn(true);
    try {
      const msg = await requestPasswordReset(emailInput);
      setResetNotice(msg);
    } catch (err) {
      setResetError(err instanceof Error ? err.message : String(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleCopyPortalLink = async (portal: PortalKey) => {
    try {
      await navigator.clipboard.writeText(buildPortalUrl(portal));
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard error in restricted frames
    }
  };

  // ---------- 1. Portal Hub (Pilih Portal) ----------
  if (!selectedPortal) {
    return (
      <div className="min-h-screen flex flex-col">
        {/* Clean 3-zone top bar */}
        <header className="h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-6 lg:px-10 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-xs">
              <BookOpen className="w-4 h-4" />
            </div>
            <span className="font-display text-lg font-semibold tracking-tight text-slate-900">
              RZ Bimbel
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => onSelectPortal('owner')}
              className="hover:text-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Portal Owner
            </button>
            <button
              type="button"
              onClick={() => onSelectPortal('guru')}
              className="hover:text-orange-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Portal Guru
            </button>
            <button
              type="button"
              onClick={() => onSelectPortal('orang_tua')}
              className="hover:text-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Portal Wali Murid
            </button>
          </nav>

          <Button size="sm" onClick={() => onSelectPortal('owner')}>
            Masuk
          </Button>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 lg:py-14 flex flex-col justify-center">
          <div className="grid lg:grid-cols-12 gap-8 items-stretch mb-10">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-semibold text-sky-700 mb-3">
                Ruang Belajar Ceria · Terhubung Cloud Firestore
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight text-balance">
                Belajar lebih menyenangkan, terpantau bersama RZ Bimbel.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 mt-4 leading-relaxed max-w-xl">
                Pilih portal sesuai peran Anda untuk mengelola jadwal, absensi, evaluasi belajar,
                materi digital, hingga tagihan WhatsApp dalam satu tempat yang hangat dan rapi.
              </p>
              {requestedStudentId && (
                <div className="mt-5 p-3.5 rounded-xl border border-sky-200 bg-sky-50 text-xs text-sky-900 max-w-xl leading-relaxed">
                  Tautan ini mengarah ke data siswa terlindungi (
                  <code className="font-mono">{requestedStudentId}</code>). Pilih portal sesuai
                  peran Anda lalu masuk dengan akun Google yang telah diberi izin.
                </div>
              )}
              {requestedInvoiceId && (
                <div className="mt-5 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 max-w-xl leading-relaxed">
                  Tautan ini mengarah ke invoice tagihan RZ Bimbel (
                  <code className="font-mono">{requestedInvoiceId}</code>). Pilih{' '}
                  <span className="font-semibold">Portal Wali Murid</span> atau{' '}
                  <span className="font-semibold">Portal Owner</span> lalu masuk dengan akun
                  Google yang terhubung untuk melihat rincian & mengirim bukti pembayaran.
                </div>
              )}
              {connectionStatus === 'offline' && (
                <div className="mt-5 p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-800 max-w-xl">
                  Koneksi ke server Firebase belum terdeteksi (offline). Pastikan jaringan internet
                  aktif sebelum masuk.
                </div>
              )}
            </div>

            <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-amber-100 bg-amber-50 min-h-[240px] lg:min-h-[300px] relative shadow-sm">
              <img
                src="/src/assets/images/rz_cheerful_hero_1798593354873.jpg"
                alt="Ilustrasi ceria ruang belajar RZ Bimbel yang cerah dan hangat"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover absolute inset-0"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-900/55 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-5 right-5 text-white text-xs font-medium">
                Sinkronisasi real-time antara Owner, Guru, dan Wali Murid
              </div>
            </div>
          </div>

          {/* 3 Dedicated Cheerful Portal Entry Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PORTAL_LIST.map((portal) => {
              const Icon = portal.icon;
              return (
                <div
                  key={portal.key}
                  className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
                >
                  <div className={`h-1.5 w-full ${portal.accentBar}`} />
                  <div className="p-6 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <div
                          className={`w-11 h-11 rounded-xl ${portal.accentBg} text-white flex items-center justify-center shadow-xs`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="font-mono text-xs text-slate-400">/{portal.slug}</span>
                      </div>

                      <h2 className="font-display text-lg font-semibold text-slate-900 mt-5">
                        {portal.title}
                      </h2>
                      <p className={`text-xs font-medium mt-1 ${portal.accentText}`}>
                        {portal.tagline}
                      </p>
                      <p className="text-sm text-slate-600 mt-3 leading-relaxed">
                        {portal.description}
                      </p>

                      <ul className="mt-5 pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-600">
                        {portal.highlights.map((item) => (
                          <li key={item} className="leading-snug">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-6">
                      <button
                        type="button"
                        onClick={() => onSelectPortal(portal.key)}
                        className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white rounded-xl transition-colors cursor-pointer ${portal.accentBg} ${portal.accentBgHover}`}
                      >
                        <span>Buka {portal.title}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </main>

        <footer className="py-5 px-6 border-t border-slate-200/80 bg-white/80 text-center text-xs text-slate-500">
          RZ Bimbel · Database terpusat proyek{' '}
          <span className="font-mono text-slate-700">{firebaseConfig.projectId}</span>
        </footer>
      </div>
    );
  }

  // ---------- 2. Dedicated Portal Sign-In View ----------
  const portal = PORTAL_DEFINITIONS[selectedPortal];
  const PortalIcon = portal.icon;

  return (
    <div className="min-h-screen grid lg:grid-cols-12 items-stretch">
      {/* Left cheerful classroom illustration panel */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 overflow-hidden bg-amber-50">
        <img
          src="/src/assets/images/rz_cheerful_hero_1798593354873.jpg"
          alt="Ilustrasi ceria ruang belajar RZ Bimbel"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-900/25 to-slate-900/10" />
        <div className="relative z-10 flex flex-col justify-between p-12 w-full">
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => onSelectPortal(null)}
              className="flex items-center gap-2.5 text-white cursor-pointer hover:opacity-90"
            >
              <div className={`w-9 h-9 rounded-xl ${portal.accentBg} text-white flex items-center justify-center shadow-sm`}>
                <BookOpen className="w-4 h-4" />
              </div>
              <span className="font-display text-lg font-semibold tracking-tight drop-shadow-xs">
                RZ Bimbel
              </span>
            </button>
            <span className="font-mono text-xs text-white/90">/{portal.slug}</span>
          </div>

          <div className="max-w-lg text-white">
            <p className="text-xs font-medium text-amber-200 mb-2">{portal.tagline}</p>
            <h1 className="font-display text-4xl font-bold tracking-tight leading-tight text-balance">
              {portal.title}
            </h1>
            <p className="mt-4 text-sm text-slate-100 leading-relaxed">{portal.description}</p>
            <div className="mt-8 pt-6 border-t border-white/20 space-y-2 text-xs text-slate-100">
              {portal.highlights.map((h) => (
                <p key={h}>{h}</p>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Right tailored sign-in column */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 bg-white">
        <div className="w-full max-w-sm mx-auto">
          <button
            type="button"
            onClick={() => onSelectPortal(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-8 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Pilih portal lain
          </button>

          <div
            className={`w-12 h-12 rounded-2xl ${portal.accentBg} text-white flex items-center justify-center mb-5 shadow-xs`}
          >
            <PortalIcon className="w-6 h-6" />
          </div>

          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Masuk ke {portal.title}
          </h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">{portal.tagline}.</p>

          {requestedInvoiceId && (
            <div className="mt-5 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 leading-relaxed">
              Masuk untuk membuka invoice <code className="font-mono">{requestedInvoiceId}</code>,
              mencetak kwitansi, atau mengirim bukti pembayaran.
            </div>
          )}

          {connectionStatus === 'offline' && (
            <div className="mt-6 p-4 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-800 leading-relaxed">
              Koneksi ke server Firebase belum terdeteksi (offline). Pastikan konfigurasi proyek
              Firebase aktif dan internet terhubung.
            </div>
          )}

          {authError && (
            <div className="mt-6 p-4 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-800 leading-relaxed">
              {authError}
            </div>
          )}

          {resetNotice && (
            <div className="mt-5 p-3.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-900 leading-relaxed">
              {resetNotice}
            </div>
          )}

          {resetError && (
            <div className="mt-5 p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-800 leading-relaxed">
              {resetError}
            </div>
          )}

          <div className="mt-7 space-y-3">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={signingIn}
              className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-xl hover:bg-sky-50/50 hover:border-sky-300 active:bg-sky-50 transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>{signingIn ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowEmailForm((prev) => !prev);
                clearAuthError();
                setResetNotice(null);
                setResetError(null);
              }}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5" />
              {showEmailForm ? 'Tutup form Email & Kata Sandi' : 'Masuk dengan Email & Kata Sandi'}
            </button>

            {showEmailForm && (
              <form
                onSubmit={handleEmailSignIn}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Terdaftar
                  </label>
                  <input
                    type="email"
                    required
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700">Kata Sandi</label>
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={signingIn}
                      className="text-[11px] font-medium text-sky-700 hover:underline cursor-pointer"
                    >
                      Lupa kata sandi?
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={signingIn}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white rounded-xl transition-colors cursor-pointer disabled:opacity-60 ${portal.accentBg} ${portal.accentBgHover}`}
                >
                  <KeyRound className="w-4 h-4" />
                  {signingIn ? 'Memverifikasi...' : 'Masuk'}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => handleCopyPortalLink(selectedPortal)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Link2 className="w-3.5 h-3.5" />}
              {copiedLink ? 'Tautan portal disalin' : `Salin tautan ${portal.title}`}
            </button>
          </div>

          <div className="mt-7 pt-5 border-t border-slate-100 space-y-3 text-xs text-slate-500">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className={`w-4 h-4 shrink-0 mt-0.5 ${portal.accentIconColor}`} />
              <p className="leading-relaxed">
                Hanya email yang telah didaftarkan oleh Owner RZ Bimbel yang dapat masuk ke sistem.
                Akun Owner utama bersifat tetap dan tidak dapat dibuat oleh pengguna lain.
              </p>
            </div>
            <div className="flex items-center gap-3 pl-6 pt-1 text-[11px]">
              {PORTAL_LIST.filter((p) => p.key !== selectedPortal).map((other) => (
                <button
                  key={other.key}
                  type="button"
                  onClick={() => onSelectPortal(other.key)}
                  className="text-slate-500 hover:text-slate-900 underline cursor-pointer"
                >
                  Ke {other.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function PendingApprovalView({ requestedPortal }: { requestedPortal: PortalKey | null }) {
  const { profile, signOut } = useAuth();
  const [copied, setCopied] = useState(false);

  const isDisabled = profile?.status === 'nonaktif';
  const reqDef = requestedPortal ? PORTAL_DEFINITIONS[requestedPortal] : null;

  const copyUid = async () => {
    if (!profile?.uid) return;
    await navigator.clipboard.writeText(profile.uid);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
        <div className="w-11 h-11 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mb-5">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <h1 className="font-display text-xl font-semibold text-slate-900">
          {isDisabled ? 'Akun Dinonaktifkan' : 'Menunggu Aktivasi Akses'}
        </h1>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          {isDisabled
            ? 'Akun Anda saat ini berstatus nonaktif. Hubungi Owner RZ Bimbel untuk mengaktifkan kembali akses.'
            : reqDef
              ? `Anda masuk melalui ${reqDef.title}. Demi keamanan data siswa, Owner RZ Bimbel perlu mengaktifkan peran akun Anda sebagai ${reqDef.shortLabel} terlebih dahulu.`
              : 'Akun Google Anda berhasil terhubung ke Firebase. Owner RZ Bimbel perlu menetapkan peran akun Anda (Guru atau Wali Murid) terlebih dahulu.'}
        </p>

        <div className="mt-6 p-4 rounded-xl bg-sky-50/60 border border-sky-100 space-y-2 text-xs">
          <div>
            <span className="text-slate-500">Email</span>
            <p className="font-medium text-slate-900 mt-0.5">{profile?.email}</p>
          </div>
          <div>
            <span className="text-slate-500">Nama</span>
            <p className="font-medium text-slate-900 mt-0.5">{profile?.displayName}</p>
          </div>
          <div>
            <span className="text-slate-500">UID Firebase</span>
            <div className="flex items-center justify-between gap-2 mt-0.5">
              <code className="font-mono text-slate-800 truncate">{profile?.uid}</code>
              <button
                type="button"
                onClick={copyUid}
                className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-800 font-medium cursor-pointer shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Disalin' : 'Salin'}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <Button variant="secondary" onClick={signOut}>
            <LogOut className="w-4 h-4" />
            Keluar Akun
          </Button>
        </div>
      </div>
    </div>
  );
}

export function WrongPortalView({
  actualPortal,
  requestedPortal,
  onGoToAuthorized,
}: {
  actualPortal: PortalKey;
  requestedPortal: PortalKey;
  onGoToAuthorized: () => void;
}) {
  const { signOut } = useAuth();
  const actualDef = PORTAL_DEFINITIONS[actualPortal];
  const reqDef = PORTAL_DEFINITIONS[requestedPortal];
  const Icon = actualDef.icon;

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
        <div
          className={`w-11 h-11 rounded-2xl ${actualDef.accentSoftBg} ${actualDef.accentIconColor} flex items-center justify-center mb-5`}
        >
          <Icon className="w-5 h-5" />
        </div>
        <h1 className="font-display text-xl font-semibold text-slate-900">
          Akun terdaftar di {actualDef.title}
        </h1>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Anda sedang membuka tautan <span className="font-medium">{reqDef.title}</span>, namun
          peran akun Google Anda di Firebase adalah{' '}
          <span className="font-medium">{actualDef.shortLabel}</span>.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onGoToAuthorized}
            className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white rounded-xl cursor-pointer ${actualDef.accentBg} ${actualDef.accentBgHover}`}
          >
            Buka {actualDef.title}
            <ArrowRight className="w-4 h-4" />
          </button>
          <Button variant="secondary" onClick={signOut}>
            <LogOut className="w-4 h-4" />
            Ganti Akun
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AccessDeniedView({
  reason,
  email,
  onBackToLogin,
}: {
  reason: Exclude<AccessDeniedReason, null>;
  email: string | null;
  onBackToLogin: () => void;
}) {
  const title =
    reason === 'disabled'
      ? 'Akses Akun Dinonaktifkan'
      : reason === 'unverified'
        ? 'Email Belum Terverifikasi'
        : 'Email Belum Terdaftar';

  const message =
    reason === 'disabled'
      ? 'Owner RZ Bimbel sedang menonaktifkan izin masuk untuk email ini. Hubungi Owner bila Anda membutuhkan pengaktifan kembali.'
      : reason === 'unverified'
        ? 'Akun Anda belum memiliki email terverifikasi. Silakan gunakan akun Google atau email yang sudah diverifikasi.'
        : 'Hanya email Guru dan Orang Tua Murid yang telah didaftarkan oleh Owner RZ Bimbel yang dapat masuk ke sistem.';

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-rose-200/80 rounded-2xl p-8 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-5">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="font-display text-xl font-bold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">{message}</p>

        {email && (
          <div className="mt-5 p-3.5 rounded-xl bg-rose-50/60 border border-rose-100 text-xs">
            <span className="text-slate-500">Email yang digunakan</span>
            <p className="font-mono font-medium text-rose-900 mt-0.5 break-all">{email}</p>
          </div>
        )}

        <p className="text-xs text-slate-500 mt-4 leading-relaxed">
          Minta Owner RZ Bimbel mendaftarkan email di atas melalui menu{' '}
          <span className="font-medium text-slate-700">Guru, Wali &amp; Akses</span> dan menetapkan
          peran Guru atau Orang Tua.
        </p>

        <div className="mt-6 flex justify-end">
          <Button onClick={onBackToLogin}>
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Halaman Masuk
          </Button>
        </div>
      </div>
    </div>
  );
}

