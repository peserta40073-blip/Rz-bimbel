import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Plus, UserPlus } from 'lucide-react';
import { createSafeId, db, formatReadableError } from '../lib/firebase';
import { addDaysIso, clip, formatDate, formatRupiah, todayIso } from '../lib/format';
import { enrollStudentWithInvoice, writeAuditLog } from '../lib/services';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import {
  Button,
  EmptyState,
  Field,
  inputClass,
  Modal,
  PageHeader,
  SegmentedTabs,
  StatusText,
} from '../components/ui/Primitives';
import type { BimbelDataState } from '../hooks/useBimbelData';
import { PAYMENT_STATUS_LABELS, SUBJECT_OPTIONS } from '../types/models';

export function PackagesPage({ data }: { data: BimbelDataState }) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const isOwner = profile?.role === 'owner';

  const [tab, setTab] = useState<'kuota' | 'katalog'>('kuota');
  const [pkgModal, setPkgModal] = useState(false);
  const [enrollModal, setEnrollModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [pkgForm, setPkgForm] = useState({
    name: '',
    subject: 'Matematika',
    level: 'SMP',
    totalSessions: 8,
    price: 320000,
    durationMinutes: 90,
    description: '',
  });

  const [enrForm, setEnrForm] = useState({
    studentId: '',
    packageId: '',
    startDate: todayIso(),
    dueDate: addDaysIso(7),
    notes: '',
  });

  const actor = profile
    ? { uid: profile.uid, displayName: profile.displayName, role: profile.role }
    : null;

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !pkgForm.name.trim()) return;
    setSaving(true);
    const id = createSafeId('pkg');
    try {
      await setDoc(doc(db, 'packages', id), {
        name: clip(pkgForm.name, 120),
        subject: clip(pkgForm.subject, 80),
        level: clip(pkgForm.level, 60),
        totalSessions: Math.max(1, Math.min(200, Math.round(Number(pkgForm.totalSessions) || 8))),
        price: Math.max(0, Number(pkgForm.price) || 0),
        durationMinutes: Math.max(15, Math.min(480, Math.round(Number(pkgForm.durationMinutes) || 90))),
        description: clip(pkgForm.description, 600),
        status: 'aktif',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(
        actor,
        'TAMBAH_PAKET',
        'packages',
        `Membuat paket belajar "${pkgForm.name}" (${pkgForm.totalSessions} sesi, ${formatRupiah(pkgForm.price)}).`,
        id
      );
      showToast('Paket belajar berhasil ditambahkan.');
      setPkgModal(false);
      setPkgForm({
        name: '',
        subject: 'Matematika',
        level: 'SMP',
        totalSessions: 8,
        price: 320000,
        durationMinutes: 90,
        description: '',
      });
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const student = data.students.find((s) => s.id === enrForm.studentId);
    const pkg = data.packages.find((p) => p.id === enrForm.packageId);
    if (!student || !pkg) {
      showToast('Pilih siswa dan paket belajar.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await enrollStudentWithInvoice(actor, {
        student,
        pkg,
        startDate: enrForm.startDate,
        dueDate: enrForm.dueDate,
        notes: enrForm.notes,
      });
      showToast(
        `Paket aktif untuk ${student.fullName} & tagihan ${res.invoiceNumber} dibuat otomatis.`
      );
      setEnrollModal(false);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const togglePackageStatus = async (id: string, current: 'aktif' | 'nonaktif') => {
    try {
      await updateDoc(doc(db, 'packages', id), {
        status: current === 'aktif' ? 'nonaktif' : 'aktif',
        updatedAt: serverTimestamp(),
      });
      showToast('Status paket diperbarui.');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Paket & Kuota Belajar"
        description="Pendaftaran paket secara otomatis menerbitkan tagihan dan menghitung sisa pertemuan tiap kali absensi dicatat."
        actions={
          isOwner ? (
            <>
              <Button variant="secondary" onClick={() => setPkgModal(true)}>
                <Plus className="w-4 h-4" />
                Paket Baru
              </Button>
              <Button onClick={() => setEnrollModal(true)}>
                <UserPlus className="w-4 h-4" />
                Daftarkan Siswa
              </Button>
            </>
          ) : undefined
        }
      />

      <SegmentedTabs
        active={tab}
        onChange={setTab}
        items={[
          { id: 'kuota', label: 'Kuota Paket Siswa', count: data.enrollments.length },
          { id: 'katalog', label: 'Katalog Paket', count: data.packages.length },
        ]}
      />

      {tab === 'kuota' &&
        (data.enrollments.length === 0 ? (
          <EmptyState
            title="Belum ada siswa terdaftar di paket"
            description={
              isOwner
                ? 'Daftarkan siswa ke paket belajar agar kuota pertemuan dan tagihan dibuat secara otomatis.'
                : 'Belum ada data paket belajar yang terhubung ke akun Anda.'
            }
            action={
              isOwner ? (
                <Button onClick={() => setEnrollModal(true)}>
                  <UserPlus className="w-4 h-4" />
                  Daftarkan Siswa
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Siswa & Paket</th>
                  <th className="px-5 py-3">Progres Sesi</th>
                  <th className="px-5 py-3 text-right">Biaya Paket</th>
                  <th className="px-5 py-3">Pembayaran</th>
                  <th className="px-5 py-3">Status Kuota</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.enrollments.map((enr) => {
                  const pct =
                    enr.totalSessions > 0
                      ? Math.min(100, Math.round((enr.usedSessions / enr.totalSessions) * 100))
                      : 0;
                  const lowQuota = enr.status === 'aktif' && enr.remainingSessions <= 2;
                  return (
                    <tr key={enr.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-900">{enr.studentName}</p>
                        <p className="text-xs text-slate-500">
                          {enr.packageName}
                          {enr.startDate ? ` · Mulai ${formatDate(enr.startDate)}` : ''}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 min-w-[200px]">
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="text-slate-600 tabular-nums">
                            Terpakai {enr.usedSessions}/{enr.totalSessions}
                          </span>
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              lowQuota ? 'text-amber-700' : 'text-slate-900'
                            }`}
                          >
                            Sisa {enr.remainingSessions}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              enr.remainingSessions === 0
                                ? 'bg-red-600'
                                : lowQuota
                                  ? 'bg-amber-600'
                                  : 'bg-teal-700'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-xs text-slate-900">
                        {formatRupiah(enr.price)}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusText
                          tone={
                            enr.paymentStatus === 'lunas'
                              ? 'positive'
                              : enr.paymentStatus === 'menunggu_konfirmasi'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {PAYMENT_STATUS_LABELS[enr.paymentStatus]}
                        </StatusText>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusText
                          tone={
                            enr.status === 'selesai'
                              ? 'neutral'
                              : lowQuota
                                ? 'warning'
                                : 'positive'
                          }
                        >
                          {enr.status === 'selesai'
                            ? 'Selesai'
                            : lowQuota
                              ? 'Hampir Habis'
                              : enr.status === 'nonaktif'
                                ? 'Nonaktif'
                                : 'Aktif'}
                        </StatusText>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {tab === 'katalog' &&
        (data.packages.length === 0 ? (
          <EmptyState
            title="Belum ada katalog paket belajar"
            description="Buat paket seperti Reguler Matematika 8 Pertemuan (Rp320.000) agar mudah didaftarkan ke siswa."
            action={
              isOwner ? (
                <Button onClick={() => setPkgModal(true)}>
                  <Plus className="w-4 h-4" />
                  Tambah Paket Pertama
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {data.packages.map((pkg) => (
              <div
                key={pkg.id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs text-slate-500">
                      {pkg.subject} · {pkg.level}
                    </p>
                    <StatusText tone={pkg.status === 'aktif' ? 'positive' : 'neutral'}>
                      {pkg.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                    </StatusText>
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900 mt-1.5">
                    {pkg.name}
                  </h3>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                    {pkg.description || 'Pendampingan belajar terarah sesuai kurikulum.'}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-end justify-between gap-3">
                  <div>
                    <p className="font-mono tabular-nums text-lg font-semibold text-slate-900">
                      {formatRupiah(pkg.price)}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {pkg.totalSessions} pertemuan · {pkg.durationMinutes} menit
                    </p>
                  </div>
                  {isOwner && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => togglePackageStatus(pkg.id, pkg.status)}
                    >
                      {pkg.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ))}

      {/* Modal Paket Baru */}
      <Modal open={pkgModal} title="Buat Paket Belajar Baru" onClose={() => setPkgModal(false)}>
        <form onSubmit={handleCreatePackage} className="space-y-4">
          <Field label="Nama Paket" required>
            <input
              className={inputClass}
              value={pkgForm.name}
              onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })}
              placeholder="Contoh: Paket Matematika 8 Pertemuan"
              required
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Mata Pelajaran" required>
              <select
                className={inputClass}
                value={pkgForm.subject}
                onChange={(e) => setPkgForm({ ...pkgForm, subject: e.target.value })}
              >
                {SUBJECT_OPTIONS.map((subj) => (
                  <option key={subj} value={subj}>{subj}</option>
                ))}
              </select>
            </Field>
            <Field label="Jenjang" required>
              <input
                className={inputClass}
                value={pkgForm.level}
                onChange={(e) => setPkgForm({ ...pkgForm, level: e.target.value })}
                placeholder="SD / SMP / SMA"
                required
              />
            </Field>
            <Field label="Total Pertemuan" required>
              <input
                type="number"
                min={1}
                max={200}
                className={`${inputClass} font-mono`}
                value={pkgForm.totalSessions}
                onChange={(e) => setPkgForm({ ...pkgForm, totalSessions: Number(e.target.value) })}
                required
              />
            </Field>
            <Field label="Harga Paket (Rp)" required>
              <input
                type="number"
                min={0}
                step={5000}
                className={`${inputClass} font-mono`}
                value={pkgForm.price}
                onChange={(e) => setPkgForm({ ...pkgForm, price: Number(e.target.value) })}
                required
              />
            </Field>
            <Field label="Durasi / Sesi (Menit)" required>
              <input
                type="number"
                min={15}
                max={480}
                className={`${inputClass} font-mono`}
                value={pkgForm.durationMinutes}
                onChange={(e) => setPkgForm({ ...pkgForm, durationMinutes: Number(e.target.value) })}
                required
              />
            </Field>
          </div>
          <Field label="Deskripsi Singkat">
            <textarea
              rows={2}
              className={inputClass}
              value={pkgForm.description}
              onChange={(e) => setPkgForm({ ...pkgForm, description: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setPkgModal(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Paket'}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Daftarkan Siswa */}
      <Modal
        open={enrollModal}
        title="Daftarkan Siswa ke Paket"
        subtitle="Sistem otomatis membuat kuota pertemuan, menerbitkan tagihan baru, dan mengirim notifikasi ke orang tua."
        onClose={() => setEnrollModal(false)}
      >
        <form onSubmit={handleEnroll} className="space-y-4">
          <Field label="Pilih Siswa" required>
            <select
              className={inputClass}
              value={enrForm.studentId}
              onChange={(e) => setEnrForm({ ...enrForm, studentId: e.target.value })}
              required
            >
              <option value="">-- Pilih siswa aktif --</option>
              {data.students
                .filter((s) => s.status === 'aktif')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.grade})
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Pilih Paket Belajar" required>
            <select
              className={inputClass}
              value={enrForm.packageId}
              onChange={(e) => setEnrForm({ ...enrForm, packageId: e.target.value })}
              required
            >
              <option value="">-- Pilih paket aktif --</option>
              {data.packages
                .filter((p) => p.status === 'aktif')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.totalSessions} sesi ({formatRupiah(p.price)})
                  </option>
                ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Tanggal Mulai" required>
              <input
                type="date"
                className={inputClass}
                value={enrForm.startDate}
                onChange={(e) => setEnrForm({ ...enrForm, startDate: e.target.value })}
                required
              />
            </Field>
            <Field label="Jatuh Tempo Tagihan" required>
              <input
                type="date"
                className={inputClass}
                value={enrForm.dueDate}
                onChange={(e) => setEnrForm({ ...enrForm, dueDate: e.target.value })}
                required
              />
            </Field>
          </div>
          <Field label="Catatan Tagihan">
            <input
              className={inputClass}
              value={enrForm.notes}
              onChange={(e) => setEnrForm({ ...enrForm, notes: e.target.value })}
              placeholder="Contoh: Pembayaran bisa melalui transfer BCA / QRIS."
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setEnrollModal(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Memproses...' : 'Aktifkan Paket & Tagihan'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
