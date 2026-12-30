import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  Link2,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { formatDate, formatRupiah } from '../lib/format';
import { buildStudentUrl } from '../lib/portals';
import { useAuth } from '../components/AuthContext';
import { StudentAccessModal } from '../components/StudentAccessModal';
import {
  Button,
  EmptyState,
  SegmentedTabs,
  SkeletonRows,
  StatusText,
} from '../components/ui/Primitives';
import type { BimbelDataState } from '../hooks/useBimbelData';
import {
  ATTENDANCE_LABELS,
  COMPREHENSION_LABELS,
  INVOICE_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  type Student,
} from '../types/models';

export function StudentDetailPage({
  studentId,
  data,
  onBack,
  onOpenOperations,
  onOpenBilling,
}: {
  studentId: string;
  data: BimbelDataState;
  onBack: () => void;
  onOpenOperations: () => void;
  onOpenBilling: () => void;
}) {
  const { profile } = useAuth();
  const isOwner = profile?.role === 'owner';
  const canSeeBilling = profile?.role === 'owner' || profile?.role === 'orang_tua';

  const [tab, setTab] = useState<'ringkasan' | 'paket' | 'absensi' | 'evaluasi' | 'jadwal' | 'tagihan'>(
    'ringkasan'
  );
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);

  // Fallback direct Firestore get() for deep-linked student IDs so Security Rules verify access directly
  const fromList = data.students.find((s) => s.id === studentId) || null;
  const [fetchedStudent, setFetchedStudent] = useState<Student | null>(null);
  const [checking, setChecking] = useState(!fromList);
  const [denied, setDenied] = useState(false);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (fromList) {
      setFetchedStudent(fromList);
      setChecking(false);
      setDenied(false);
      setNotFound(false);
      return;
    }
    if (data.loading) return;

    let active = true;
    setChecking(true);
    setDenied(false);
    setNotFound(false);

    getDoc(doc(db, 'students', studentId))
      .then((snap) => {
        if (!active) return;
        if (snap.exists()) {
          setFetchedStudent({ id: snap.id, ...(snap.data() as Omit<Student, 'id'>) });
        } else {
          setNotFound(true);
        }
      })
      .catch((error) => {
        if (!active) return;
        const msg = error instanceof Error ? error.message : '';
        if (msg.includes('permission') || msg.includes('insufficient')) {
          setDenied(true);
        } else {
          setNotFound(true);
        }
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
    };
  }, [studentId, fromList, data.loading]);

  const student = fromList || fetchedStudent;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(buildStudentUrl(studentId));
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore
    }
  };

  const copyUid = async () => {
    if (!profile?.uid) return;
    try {
      await navigator.clipboard.writeText(profile.uid);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // Ignore
    }
  };

  if (checking || data.loading) {
    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Kembali ke Data Siswa
        </button>
        <SkeletonRows rows={5} cols={4} />
      </div>
    );
  }

  if (denied) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
          <div className="w-11 h-11 rounded-xl bg-red-50 text-red-700 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-900">
              Akses Data Siswa Dibatasi
            </h1>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              Akun Google Anda belum memiliki izin dari Owner RZ Bimbel untuk membuka data siswa{' '}
              <code className="font-mono text-xs text-slate-800">{studentId}</code>. Pembatasan ini
              diterapkan langsung oleh Firebase Security Rules.
            </p>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <p className="text-slate-500">
              Kirimkan UID berikut kepada Owner agar Anda dapat diberi akses:
            </p>
            <div className="flex items-center justify-between gap-2">
              <code className="font-mono text-slate-900 truncate">{profile?.uid}</code>
              <button
                type="button"
                onClick={copyUid}
                className="inline-flex items-center gap-1 text-teal-700 font-medium cursor-pointer shrink-0"
              >
                {copiedUid ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUid ? 'Disalin' : 'Salin UID'}
              </button>
            </div>
            <p className="text-slate-500 pt-1">Email: {profile?.email}</p>
          </div>
          <Button variant="secondary" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Daftar Siswa
          </Button>
        </div>
      </div>
    );
  }

  if (notFound || !student) {
    return (
      <div className="space-y-6">
        <EmptyState
          title="Data siswa tidak ditemukan"
          description={`Tautan siswa "${studentId}" tidak ditemukan di Cloud Firestore atau sudah tidak tersedia.`}
          action={
            <Button variant="secondary" onClick={onBack}>
              <ArrowLeft className="w-4 h-4" />
              Kembali ke Daftar Siswa
            </Button>
          }
        />
      </div>
    );
  }

  const enrollments = data.enrollments.filter((e) => e.studentId === student.id);
  const attendance = data.attendance.filter((a) => a.studentId === student.id);
  const reports = data.reports.filter((r) => r.studentId === student.id);
  const schedules = data.schedules.filter((s) => s.studentId === student.id);
  const invoices = data.invoices.filter((i) => i.studentId === student.id);

  const remainingSessions = enrollments
    .filter((e) => e.status === 'aktif')
    .reduce((acc, e) => acc + e.remainingSessions, 0);
  const avgScore =
    reports.length > 0
      ? Math.round(reports.reduce((acc, r) => acc + r.score, 0) / reports.length)
      : 0;
  const unpaidCount = invoices.filter((i) => i.status === 'belum_bayar').length;

  const tabs: Array<{
    id: typeof tab;
    label: string;
    count?: number;
  }> = [
    { id: 'ringkasan', label: 'Ringkasan' },
    { id: 'paket', label: 'Paket', count: enrollments.length },
    { id: 'absensi', label: 'Absensi', count: attendance.length },
    { id: 'evaluasi', label: 'Evaluasi', count: reports.length },
    { id: 'jadwal', label: 'Jadwal', count: schedules.length },
    ...(canSeeBilling ? [{ id: 'tagihan' as const, label: 'Tagihan', count: invoices.length }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Kembali ke Data Siswa
        </button>
        <div className="flex items-center gap-1.5 text-xs text-slate-500">
          <Lock className="w-3.5 h-3.5 text-teal-700" />
          Akses terlindungi Firebase
        </div>
      </div>

      {/* Student Profile Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          {student.photoUrl ? (
            <img
              src={student.photoUrl}
              alt={student.fullName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-teal-50 text-teal-800 text-lg font-semibold flex items-center justify-center shrink-0">
              {student.fullName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-display text-2xl font-semibold text-slate-900 truncate">
                {student.fullName}
              </h1>
              <StatusText tone={student.status === 'aktif' ? 'positive' : 'neutral'}>
                {student.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
              </StatusText>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              <span className="font-mono text-xs">{student.studentCode}</span> · {student.grade}
              {student.school ? ` · ${student.school}` : ''}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {student.teacherUids?.length || 0} guru terhubung · {student.parentUids?.length || 0}{' '}
              wali murid terhubung
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button variant="secondary" size="sm" onClick={copyLink}>
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Link2 className="w-3.5 h-3.5" />}
            {copiedLink ? 'Link Disalin' : 'Salin Link Siswa'}
          </Button>
          {isOwner && (
            <Button size="sm" onClick={() => setAccessModalOpen(true)}>
              <KeyRound className="w-3.5 h-3.5" />
              Kelola Akses
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-100 overflow-hidden">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Sisa Pertemuan</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {remainingSessions}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total Absensi</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {attendance.length}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Rata-rata Nilai</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {avgScore}
          </p>
        </div>
        {canSeeBilling ? (
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Tagihan Belum Bayar</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-amber-700 mt-1.5">
              {unpaidCount}
            </p>
          </div>
        ) : (
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Jadwal Aktif</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
              {schedules.length}
            </p>
          </div>
        )}
      </div>

      <SegmentedTabs active={tab} onChange={setTab} items={tabs} />

      {tab === 'ringkasan' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 text-sm">
            <h2 className="font-display text-base font-semibold text-slate-900">Biodata Siswa</h2>
            <dl className="space-y-3 text-xs">
              <div>
                <dt className="text-slate-500">Tanggal Lahir</dt>
                <dd className="text-slate-900 font-medium mt-0.5">{student.birthDate ? formatDate(student.birthDate) : '-'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Telepon / WA</dt>
                <dd className="text-slate-900 font-medium mt-0.5">{student.phone || '-'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Alamat</dt>
                <dd className="text-slate-900 mt-0.5 leading-relaxed">{student.address || '-'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Catatan Belajar</dt>
                <dd className="text-slate-700 mt-0.5 leading-relaxed">{student.notes || '-'}</dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Perkembangan Terbaru
              </h2>
              <button
                type="button"
                onClick={onOpenOperations}
                className="text-xs font-medium text-teal-700 cursor-pointer"
              >
                Kelola Sesi
              </button>
            </div>
            {reports.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                Belum ada laporan perkembangan untuk siswa ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {reports.slice(0, 5).map((r) => (
                  <div key={r.id} className="px-6 py-3.5 flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{r.topic}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {r.subject} · {formatDate(r.sessionDate)} · {r.teacherName}
                      </p>
                      {r.homework && (
                        <p className="text-xs text-slate-600 mt-1">PR: {r.homework}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono tabular-nums text-base font-semibold text-slate-900">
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
      )}

      {tab === 'paket' &&
        (enrollments.length === 0 ? (
          <EmptyState
            title="Belum ada paket belajar"
            description="Siswa ini belum didaftarkan ke paket les."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {enrollments.map((enr) => {
              const pct =
                enr.totalSessions > 0
                  ? Math.round((enr.usedSessions / enr.totalSessions) * 100)
                  : 0;
              return (
                <div key={enr.id} className="p-5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium text-slate-900 text-sm">{enr.packageName}</p>
                      <p className="text-xs text-slate-500">
                        {formatRupiah(enr.price)} · {PAYMENT_STATUS_LABELS[enr.paymentStatus]}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                      Sisa {enr.remainingSessions}/{enr.totalSessions}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        enr.remainingSessions <= 2 ? 'bg-amber-600' : 'bg-teal-700'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ))}

      {tab === 'absensi' &&
        (attendance.length === 0 ? (
          <EmptyState
            title="Belum ada catatan absensi"
            description="Riwayat kehadiran siswa akan tampil otomatis di sini."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-5 py-3">Mapel & Topik</th>
                  <th className="px-5 py-3">Guru</th>
                  <th className="px-5 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {attendance.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-3 text-xs font-mono tabular-nums">{formatDate(a.sessionDate)}</td>
                    <td className="px-5 py-3">
                      <p className="text-slate-900 font-medium">{a.subject}</p>
                      <p className="text-xs text-slate-500">{a.topic || a.notes || '-'}</p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{a.teacherName}</td>
                    <td className="px-5 py-3 text-right">
                      <StatusText tone={a.status === 'hadir' ? 'positive' : a.status === 'alpa' ? 'danger' : 'warning'}>
                        {ATTENDANCE_LABELS[a.status]}
                      </StatusText>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === 'evaluasi' &&
        (reports.length === 0 ? (
          <EmptyState
            title="Belum ada laporan evaluasi"
            description="Nilai dan catatan perkembangan guru akan tampil di sini."
          />
        ) : (
          <div className="space-y-4">
            {reports.map((r) => (
              <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      {r.subject} · {formatDate(r.sessionDate)} · {r.teacherName}
                    </p>
                    <h3 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                      {r.topic}
                    </h3>
                  </div>
                  <div className="text-right">
                    <p className="font-mono tabular-nums text-xl font-semibold text-slate-900">{r.score}</p>
                    <p className="text-xs text-slate-500">{COMPREHENSION_LABELS[r.comprehension]}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
                  <div>
                    <span className="font-medium text-slate-700">Kelebihan:</span>{' '}
                    <span className="text-slate-600">{r.strengths || '-'}</span>
                  </div>
                  <div>
                    <span className="font-medium text-slate-700">Perlu Ditingkatkan:</span>{' '}
                    <span className="text-slate-600">{r.improvements || '-'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ))}

      {tab === 'jadwal' &&
        (schedules.length === 0 ? (
          <EmptyState
            title="Belum ada jadwal"
            description="Jadwal belajar mingguan siswa belum ditambahkan."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {schedules.map((s) => (
              <div key={s.id} className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-medium text-slate-900">{s.subject}</p>
                  <p className="text-xs text-slate-500">{s.teacherName} · {s.room || 'Ruang 1'}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-slate-900">{s.dayOfWeek}</p>
                  <p className="font-mono text-xs tabular-nums text-slate-500">{s.startTime} – {s.endTime}</p>
                </div>
              </div>
            ))}
          </div>
        ))}

      {tab === 'tagihan' && canSeeBilling &&
        (invoices.length === 0 ? (
          <EmptyState
            title="Belum ada tagihan"
            description="Tagihan untuk siswa ini belum diterbitkan."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">No. Tagihan</th>
                  <th className="px-5 py-3">Paket</th>
                  <th className="px-5 py-3">Jatuh Tempo</th>
                  <th className="px-5 py-3 text-right">Nominal</th>
                  <th className="px-5 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs">{inv.invoiceNumber}</td>
                    <td className="px-5 py-3 text-xs text-slate-700">{inv.packageName}</td>
                    <td className="px-5 py-3 text-xs tabular-nums">{formatDate(inv.dueDate)}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-xs font-medium">
                      {formatRupiah(inv.amount)}
                    </td>
                    <td className="px-5 py-3 text-right">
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-5 py-3 border-t border-slate-100 text-right">
              <button
                type="button"
                onClick={onOpenBilling}
                className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
              >
                Kelola Pembayaran & Bukti Transfer
              </button>
            </div>
          </div>
        ))}

      {isOwner && (
        <StudentAccessModal
          student={accessModalOpen ? student : null}
          data={data}
          onClose={() => setAccessModalOpen(false)}
        />
      )}
    </div>
  );
}
