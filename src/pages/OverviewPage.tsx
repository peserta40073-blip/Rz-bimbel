import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Award,
  CalendarCheck2,
  CalendarDays,
  Clock,
  GraduationCap,
  Link2,
  Plus,
  Receipt,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { formatDate, formatRupiah } from '../lib/format';
import { formatReadableError } from '../lib/firebase';
import { PORTAL_LIST, type PortalKey } from '../lib/portals';
import { seedStarterDataOnce } from '../lib/services';
import { useAuth } from '../components/AuthContext';
import { ClearAllDataModal } from '../components/ClearAllDataModal';
import { useToast } from '../components/ToastContext';
import { Button, EmptyState, SkeletonRows, StatusText } from '../components/ui/Primitives';
import type { BimbelDataState } from '../hooks/useBimbelData';
import {
  ATTENDANCE_LABELS,
  COMPREHENSION_LABELS,
  INVOICE_STATUS_LABELS,
  type AppPage,
} from '../types/models';

export function OverviewPage({
  activePortal,
  actualRole,
  onSwitchPreviewPortal,
  data,
  onNavigate,
}: {
  activePortal: PortalKey;
  actualRole: PortalKey;
  onSwitchPreviewPortal: (portal: PortalKey) => void;
  data: BimbelDataState;
  onNavigate: (page: AppPage) => void;
}) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [seeding, setSeeding] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);

  const totalOperationalCount =
    data.students.length +
    data.parents.length +
    data.teachers.length +
    data.studentParents.length +
    data.teacherStudents.length +
    data.packages.length +
    data.enrollments.length +
    data.attendance.length +
    data.schedules.length +
    data.reports.length +
    data.materials.length +
    data.invoices.length +
    data.payments.length +
    data.notifications.length +
    data.auditLogs.length;

  const metrics = useMemo(() => {
    const activeStudents = data.students.filter((s) => s.status === 'aktif').length;
    const activeTeachers = data.teachers.filter((t) => t.status === 'aktif').length;
    const lowQuotaEnrollments = data.enrollments.filter(
      (e) => e.status === 'aktif' && e.remainingSessions <= 2
    );
    const totalRevenue = data.invoices
      .filter((i) => i.status === 'lunas')
      .reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
    const pendingInvoices = data.invoices.filter((i) => i.status === 'belum_bayar');
    const pendingPayments = data.payments.filter((p) => p.status === 'menunggu_konfirmasi');
    const attendanceCounts = [
      { label: 'Hadir', count: data.attendance.filter((a) => a.status === 'hadir').length },
      { label: 'Izin', count: data.attendance.filter((a) => a.status === 'izin').length },
      { label: 'Sakit', count: data.attendance.filter((a) => a.status === 'sakit').length },
      { label: 'Alpa', count: data.attendance.filter((a) => a.status === 'alpa').length },
    ];
    const avgScore =
      data.reports.length > 0
        ? Math.round(
            data.reports.reduce((acc, r) => acc + (Number(r.score) || 0), 0) / data.reports.length
          )
        : 0;
    const totalRemainingSessions = data.enrollments
      .filter((e) => e.status === 'aktif')
      .reduce((acc, e) => acc + (Number(e.remainingSessions) || 0), 0);

    return {
      activeStudents,
      activeTeachers,
      lowQuotaEnrollments,
      totalRevenue,
      pendingInvoices,
      pendingPayments,
      attendanceCounts,
      avgScore,
      totalRemainingSessions,
    };
  }, [data]);

  const handleSeed = async () => {
    if (!profile) return;
    setSeeding(true);
    try {
      const ran = await seedStarterDataOnce({
        uid: profile.uid,
        displayName: profile.displayName,
        role: profile.role,
      });
      if (ran) {
        showToast('Data contoh berhasil ditambahkan ke Cloud Firestore.');
      } else {
        showToast('Data awal sudah pernah diisi sebelumnya.', 'info');
      }
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSeeding(false);
    }
  };

  if (data.loading) {
    return (
      <div className="space-y-6">
        <div className="h-36 rounded-2xl bg-sky-50 border border-sky-100 animate-pulse" />
        <SkeletonRows rows={4} cols={4} />
      </div>
    );
  }

  const firstName = profile?.displayName?.split(' ')[0] || 'Sahabat';

  const WelcomeBanner = ({
    kicker,
    title,
    subtitle,
    actions,
  }: {
    kicker: string;
    title: string;
    subtitle: string;
    actions: React.ReactNode;
  }) => (
    <div className="relative rounded-2xl overflow-hidden border border-sky-100/90 bg-gradient-to-br from-sky-50 via-amber-50/40 to-emerald-50/40 shadow-xs">
      <img
        src="/src/assets/images/rz_cheerful_banner_1798593357029.jpg"
        alt="Latar belakang ceria alat belajar RZ Bimbel"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-right opacity-95 pointer-events-none"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[#F7FBFF]/95 via-[#FBFDF7]/85 to-transparent pointer-events-none" />
      <div className="relative z-10 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-xl">
          <p className="text-xs font-semibold text-sky-700 mb-1.5">{kicker}</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
            {title}
          </h1>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap shrink-0">{actions}</div>
      </div>
    </div>
  );

  // =========================================================================
  // 1. PORTAL GURU — Beranda Pengajar
  // =========================================================================
  if (activePortal === 'guru') {
    return (
      <div className="space-y-6">
        <WelcomeBanner
          kicker="Portal Guru · RZ Bimbel"
          title={`Semangat mengajar, ${firstName}!`}
          subtitle="Pantau jadwal hari ini, catat kehadiran siswa binaan, tulis evaluasi belajar, dan bagikan modul ceria."
          actions={
            <>
              <Button variant="secondary" onClick={() => onNavigate('materi')}>
                Unggah Materi
              </Button>
              <button
                type="button"
                onClick={() => onNavigate('operasional')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                Isi Absensi & Evaluasi
              </button>
            </>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Siswa Binaan</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
                {metrics.activeStudents}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Jadwal Terdaftar</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
                {data.schedules.length}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5" />
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Sesi Absensi</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-orange-700 mt-1.5">
                {data.attendance.length}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <CalendarCheck2 className="w-5 h-5" />
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Laporan Evaluasi</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
                {data.reports.length}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Jadwal Mengajar */}
          <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-orange-600" />
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Jadwal Mengajar
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('operasional')}
                className="text-xs font-medium text-orange-700 hover:text-orange-800 cursor-pointer"
              >
                Semua Jadwal
              </button>
            </div>
            {data.schedules.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada jadwal mengajar yang ditugaskan oleh Owner kepada akun Anda.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.schedules.slice(0, 6).map((s) => (
                  <div key={s.id} className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-orange-50/30">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{s.studentName}</p>
                      <p className="text-xs text-slate-500">
                        {s.subject} · {s.room || 'Ruang 1'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-medium text-slate-900">{s.dayOfWeek}</p>
                      <p className="font-mono tabular-nums text-xs text-slate-500">
                        {s.startTime} – {s.endTime}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Siswa Binaan & Sisa Pertemuan */}
          <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Kuota Siswa Binaan
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('paket')}
                className="text-xs font-medium text-orange-700 hover:text-orange-800 cursor-pointer"
              >
                Detail
              </button>
            </div>
            {data.enrollments.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada paket siswa binaan yang terhubung.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.enrollments.slice(0, 6).map((enr) => {
                  const pct =
                    enr.totalSessions > 0
                      ? Math.min(100, Math.round((enr.usedSessions / enr.totalSessions) * 100))
                      : 0;
                  return (
                    <div key={enr.id} className="px-6 py-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {enr.studentName}
                          </p>
                          <p className="text-xs text-slate-500 truncate">{enr.packageName}</p>
                        </div>
                        <span
                          className={`font-mono tabular-nums text-xs font-semibold shrink-0 ${
                            enr.remainingSessions <= 2 ? 'text-amber-700' : 'text-slate-800'
                          }`}
                        >
                          Sisa {enr.remainingSessions}/{enr.totalSessions}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            enr.remainingSessions <= 2 ? 'bg-amber-500' : 'bg-orange-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. PORTAL WALI MURID — Beranda Keluarga
  // =========================================================================
  if (activePortal === 'orang_tua') {
    return (
      <div className="space-y-6">
        <WelcomeBanner
          kicker="Portal Wali Murid · RZ Bimbel"
          title={`Selamat datang, ${firstName}!`}
          subtitle="Ikuti perkembangan belajar, kehadiran, sisa pertemuan paket, materi digital, dan tagihan anak dengan mudah."
          actions={
            <>
              <Button variant="secondary" onClick={() => onNavigate('operasional')}>
                Lihat Rapor & Absensi
              </Button>
              <button
                type="button"
                onClick={() => onNavigate('keuangan')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap min-h-[40px]"
              >
                Cek Tagihan & Bayar
              </button>
            </>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Anak Terhubung</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
                {data.students.length}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Sisa Pertemuan</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1.5">
                {metrics.totalRemainingSessions} sesi
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Rata-rata Nilai</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
                {metrics.avgScore}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Tagihan Aktif</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1.5">
                {metrics.pendingInvoices.length}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Kuota Paket Anak */}
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Sisa Kuota Paket Anak
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('paket')}
                className="text-xs font-medium text-emerald-700 cursor-pointer"
              >
                Detail Paket
              </button>
            </div>
            {data.enrollments.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada paket belajar aktif yang terhubung ke akun Anda. Hubungi admin RZ Bimbel
                bila anak Anda sudah terdaftar.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.enrollments.map((enr) => {
                  const pct =
                    enr.totalSessions > 0
                      ? Math.round((enr.usedSessions / enr.totalSessions) * 100)
                      : 0;
                  return (
                    <div key={enr.id} className="p-5 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{enr.studentName}</p>
                          <p className="text-xs text-slate-500">{enr.packageName}</p>
                        </div>
                        <span
                          className={`font-mono tabular-nums text-xs font-semibold ${
                            enr.remainingSessions <= 2 ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          Sisa {enr.remainingSessions}/{enr.totalSessions}
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            enr.remainingSessions <= 2 ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      {enr.remainingSessions <= 2 && (
                        <p className="text-xs text-amber-700">
                          Kuota hampir habis. Silakan konfirmasi perpanjangan paket dengan admin.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Tagihan Terbaru */}
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">Tagihan & Bukti Bayar</h2>
              <button
                type="button"
                onClick={() => onNavigate('keuangan')}
                className="text-xs font-medium text-emerald-700 cursor-pointer"
              >
                Kelola Pembayaran
              </button>
            </div>
            {data.invoices.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Belum ada tagihan yang diterbitkan untuk akun Anda.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.invoices.slice(0, 5).map((inv) => (
                  <div key={inv.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{inv.invoiceNumber}</p>
                      <p className="text-xs text-slate-500">
                        {inv.studentName} · Jatuh tempo {formatDate(inv.dueDate)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono tabular-nums text-xs font-medium text-slate-900">
                        {formatRupiah(inv.amount)}
                      </p>
                      <StatusText
                        tone={
                          inv.status === 'lunas'
                            ? 'positive'
                            : inv.status === 'menunggu_konfirmasi'
                              ? 'warning'
                              : 'danger'
                        }
                      >
                        {INVOICE_STATUS_LABELS[inv.status]}
                      </StatusText>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Absensi Terbaru Anak
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('operasional')}
                className="text-xs font-medium text-emerald-700 cursor-pointer"
              >
                Semua
              </button>
            </div>
            {data.attendance.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">Belum ada catatan absensi.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.attendance.slice(0, 5).map((a) => (
                  <div key={a.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{a.studentName}</p>
                      <p className="text-xs text-slate-500">
                        {a.subject} · {formatDate(a.sessionDate)}
                      </p>
                    </div>
                    <StatusText
                      tone={
                        a.status === 'hadir' ? 'positive' : a.status === 'alpa' ? 'danger' : 'warning'
                      }
                    >
                      {ATTENDANCE_LABELS[a.status]}
                    </StatusText>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Evaluasi Perkembangan Terbaru
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('operasional')}
                className="text-xs font-medium text-emerald-700 cursor-pointer"
              >
                Semua
              </button>
            </div>
            {data.reports.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">Belum ada laporan evaluasi dari guru.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.reports.slice(0, 5).map((r) => (
                  <div key={r.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{r.studentName}</p>
                      <p className="text-xs text-slate-500 truncate max-w-[240px]">
                        {r.subject} · {r.topic}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                        {r.score}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {COMPREHENSION_LABELS[r.comprehension]}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. PORTAL OWNER — Pusat Kendali Ceria
  // =========================================================================
  return (
    <div className="space-y-6">
      <WelcomeBanner
        kicker="Portal Owner · RZ Bimbel"
        title={`Halo, ${firstName}! Siap mendampingi belajar hari ini.`}
        subtitle="Kelola siswa, guru, jadwal, invoice WhatsApp, dan pantau kemajuan belajar secara real-time."
        actions={
          <>
            {totalOperationalCount > 0 && (
              <Button variant="secondary" onClick={() => setClearModalOpen(true)}>
                <Trash2 className="w-4 h-4 text-rose-600" />
                Hapus Semua Data
              </Button>
            )}
            <Button variant="secondary" onClick={() => onNavigate('operasional')}>
              Catat Absensi
            </Button>
            <Button onClick={() => onNavigate('siswa')}>
              <Plus className="w-4 h-4" />
              Tambah Siswa
            </Button>
          </>
        }
      />

      {/* Quick Portal Directory Strip for Owner */}
      {actualRole === 'owner' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PORTAL_LIST.map((portal) => {
            const Icon = portal.icon;
            const isCurrent = activePortal === portal.key;
            return (
              <button
                key={portal.key}
                type="button"
                onClick={() => onSwitchPreviewPortal(portal.key)}
                className={`text-left p-4 rounded-2xl border bg-white transition-all cursor-pointer flex items-center justify-between gap-3 shadow-xs hover:shadow-sm ${
                  isCurrent
                    ? `${portal.accentBorder} ring-2 ring-inset ring-sky-500/15`
                    : 'border-slate-200/90 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl ${portal.accentBg} text-white flex items-center justify-center shrink-0 shadow-xs`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{portal.title}</p>
                    <p className="text-xs text-slate-500 font-mono truncate">/{portal.slug}</p>
                  </div>
                </div>
                <span
                  className={`text-xs font-medium inline-flex items-center gap-1 shrink-0 ${
                    isCurrent ? portal.accentText : 'text-slate-500'
                  }`}
                >
                  {isCurrent ? 'Aktif' : 'Buka'}
                  {!isCurrent && <Link2 className="w-3.5 h-3.5" />}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Owner Cheerful KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Siswa Aktif</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1.5">
              {metrics.activeStudents}
            </p>
            <p className="text-xs text-slate-500 mt-1">{metrics.activeTeachers} guru aktif</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Pemasukan Lunas</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1.5">
              {formatRupiah(metrics.totalRevenue)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {metrics.pendingInvoices.length} tagihan belum bayar
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Konfirmasi Bayar</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1.5">
              {metrics.pendingPayments.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Menunggu verifikasi</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Receipt className="w-5 h-5" />
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Kuota Hampir Habis</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-orange-700 mt-1.5">
              {metrics.lowQuotaEnrollments.length}
            </p>
            <p className="text-xs text-slate-500 mt-1">Sisa ≤ 2 pertemuan</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {data.students.length === 0 && data.packages.length === 0 && (
        <EmptyState
          showImage
          title="Ruang belajar RZ Bimbel siap dimulai!"
          description="Saat ini seluruh data masih kosong dan bersih. Tambahkan siswa pertama Anda untuk mulai mencatat jadwal, absensi, materi, dan invoice WhatsApp."
          action={
            <div className="flex flex-col items-center gap-3">
              <Button onClick={() => onNavigate('siswa')}>
                <Plus className="w-4 h-4" />
                Tambah Siswa Pertama
              </Button>
              <button
                type="button"
                onClick={handleSeed}
                disabled={seeding}
                className="text-xs text-slate-500 hover:text-sky-700 underline cursor-pointer disabled:opacity-50"
              >
                {seeding ? 'Menyiapkan data contoh...' : 'Atau isi data contoh (opsional)'}
              </button>
            </div>
          }
        />
      )}

      {(data.students.length > 0 || data.attendance.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs">
            <div className="flex items-center justify-between gap-4 mb-5">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Distribusi Kehadiran
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Rekap langsung dari {data.attendance.length} catatan absensi Firestore
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('operasional')}
                className="text-xs font-medium text-sky-700 hover:text-sky-800 inline-flex items-center gap-1 cursor-pointer"
              >
                Kelola <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.attendanceCounts} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" name="Jumlah Sesi" fill="#0284C7" radius={[8, 8, 0, 0]} maxBarSize={52} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl divide-y divide-slate-100 shadow-xs">
            <div className="px-6 py-4 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Perlu Tindak Lanjut
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('keuangan')}
                className="text-xs font-medium text-sky-700 hover:text-sky-800 cursor-pointer"
              >
                Keuangan
              </button>
            </div>

            {metrics.pendingPayments.length === 0 && metrics.lowQuotaEnrollments.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 leading-relaxed">
                Tidak ada bukti pembayaran tertunda maupun siswa dengan sisa pertemuan ≤ 2 saat ini.
              </div>
            ) : (
              <>
                {metrics.pendingPayments.slice(0, 3).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onNavigate('keuangan')}
                    className="w-full text-left px-6 py-3.5 hover:bg-sky-50/40 transition-colors cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{p.studentName}</p>
                      <p className="text-xs text-slate-500 truncate">
                        Bukti bayar · {p.invoiceNumber || 'Tagihan'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono tabular-nums text-xs font-medium text-slate-900">
                        {formatRupiah(p.amount)}
                      </p>
                      <StatusText tone="warning">Konfirmasi</StatusText>
                    </div>
                  </button>
                ))}
                {metrics.lowQuotaEnrollments.slice(0, 4).map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => onNavigate('paket')}
                    className="w-full text-left px-6 py-3.5 hover:bg-sky-50/40 transition-colors cursor-pointer flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{e.studentName}</p>
                      <p className="text-xs text-slate-500 truncate">{e.packageName}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono tabular-nums text-xs font-semibold text-amber-700">
                        Sisa {e.remainingSessions}/{e.totalSessions}
                      </p>
                      <StatusText tone={e.remainingSessions === 0 ? 'danger' : 'warning'}>
                        {e.remainingSessions === 0 ? 'Kuota Habis' : 'Hampir Habis'}
                      </StatusText>
                    </div>
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">Absensi Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('operasional')}
              className="text-xs font-medium text-sky-700 cursor-pointer"
            >
              Semua
            </button>
          </div>
          {data.attendance.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">Belum ada catatan absensi tersimpan.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.attendance.slice(0, 5).map((a) => (
                <div key={a.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{a.studentName}</p>
                    <p className="text-xs text-slate-500">
                      {a.subject} · {formatDate(a.sessionDate)}
                    </p>
                  </div>
                  <StatusText
                    tone={a.status === 'hadir' ? 'positive' : a.status === 'alpa' ? 'danger' : 'warning'}
                  >
                    {ATTENDANCE_LABELS[a.status]}
                  </StatusText>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Evaluasi Perkembangan Terbaru
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('operasional')}
              className="text-xs font-medium text-sky-700 cursor-pointer"
            >
              Semua
            </button>
          </div>
          {data.reports.length === 0 ? (
            <div className="p-6 text-xs text-slate-500">
              Belum ada laporan perkembangan siswa tersimpan.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.reports.slice(0, 5).map((r) => (
                <div key={r.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{r.studentName}</p>
                    <p className="text-xs text-slate-500 truncate max-w-[240px]">
                      {r.subject} · {r.topic}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {r.score}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {COMPREHENSION_LABELS[r.comprehension]}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ClearAllDataModal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        totalOperationalCount={totalOperationalCount}
      />
    </div>
  );
}
