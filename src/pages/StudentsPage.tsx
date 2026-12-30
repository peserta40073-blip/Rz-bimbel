import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Download, Eye, KeyRound, Pencil, Plus, Search, Upload } from 'lucide-react';
import {
  createSafeId,
  db,
  firebaseConsoleLinks,
  formatReadableError,
  handleFirestoreError,
  OperationType,
  uploadFileToStorage,
} from '../lib/firebase';
import { clip, exportToCsv, formatDate, makeStudentCode } from '../lib/format';
import { writeAuditLog } from '../lib/services';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import { StudentAccessModal } from '../components/StudentAccessModal';
import {
  Button,
  EmptyState,
  Field,
  inputClass,
  Modal,
  PageHeader,
  SegmentedTabs,
  SkeletonRows,
  StatusText,
} from '../components/ui/Primitives';
import type { BimbelDataState } from '../hooks/useBimbelData';
import { ATTENDANCE_LABELS, COMPREHENSION_LABELS, type Student } from '../types/models';

export function StudentsPage({
  data,
  onOpenStudent,
}: {
  data: BimbelDataState;
  onOpenStudent: (studentId: string) => void;
}) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const isOwner = profile?.role === 'owner';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'semua' | 'aktif' | 'nonaktif'>('aktif');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [detailStudent, setDetailStudent] = useState<Student | null>(null);
  const [accessStudent, setAccessStudent] = useState<Student | null>(null);
  const [saving, setSaving] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  const [form, setForm] = useState({
    studentCode: '',
    fullName: '',
    grade: '',
    school: '',
    birthDate: '',
    phone: '',
    address: '',
    notes: '',
  });
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.students.filter((s) => {
      if (statusFilter !== 'semua' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.grade.toLowerCase().includes(q) ||
        (s.school || '').toLowerCase().includes(q)
      );
    });
  }, [data.students, search, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setStorageWarning(null);
    setPhotoFile(null);
    setForm({
      studentCode: makeStudentCode(),
      fullName: '',
      grade: '',
      school: '',
      birthDate: '',
      phone: '',
      address: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (stu: Student) => {
    setEditing(stu);
    setStorageWarning(null);
    setPhotoFile(null);
    setForm({
      studentCode: stu.studentCode,
      fullName: stu.fullName,
      grade: stu.grade,
      school: stu.school || '',
      birthDate: stu.birthDate || '',
      phone: stu.phone || '',
      address: stu.address || '',
      notes: stu.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!form.fullName.trim() || !form.grade.trim()) {
      showToast('Nama lengkap dan kelas wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    setStorageWarning(null);
    const id = editing ? editing.id : createSafeId('stu');

    try {
      let photoUrl = editing?.photoUrl || '';
      let storagePath = editing?.storagePath || '';

      if (photoFile) {
        try {
          const uploaded = await uploadFileToStorage('students', id, photoFile);
          photoUrl = uploaded.url;
          storagePath = uploaded.path;
        } catch (err) {
          setStorageWarning(
            `Foto belum dapat diunggah ke Firebase Storage (${formatReadableError(err)}). Aktifkan Storage di Firebase Console jika diperlukan; data teks siswa tetap disimpan.`
          );
        }
      }

      if (editing) {
        await updateDoc(doc(db, 'students', id), {
          studentCode: clip(form.studentCode || editing.studentCode, 32),
          fullName: clip(form.fullName, 120),
          grade: clip(form.grade, 40),
          school: clip(form.school, 120),
          birthDate: clip(form.birthDate, 20),
          phone: clip(form.phone, 32),
          address: clip(form.address, 300),
          notes: clip(form.notes, 1000),
          ...(photoUrl ? { photoUrl: clip(photoUrl, 600) } : {}),
          ...(storagePath ? { storagePath: clip(storagePath, 300) } : {}),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          { uid: profile.uid, displayName: profile.displayName, role: profile.role },
          'UBAH_SISWA',
          'students',
          `Memperbarui data siswa ${form.fullName} (${form.studentCode}).`,
          id
        );
        showToast('Data siswa berhasil diperbarui.');
      } else {
        await setDoc(doc(db, 'students', id), {
          studentCode: clip(form.studentCode || makeStudentCode(), 32),
          fullName: clip(form.fullName, 120),
          grade: clip(form.grade, 40),
          school: clip(form.school, 120),
          birthDate: clip(form.birthDate, 20),
          phone: clip(form.phone, 32),
          address: clip(form.address, 300),
          notes: clip(form.notes, 1000),
          ...(photoUrl ? { photoUrl: clip(photoUrl, 600) } : {}),
          ...(storagePath ? { storagePath: clip(storagePath, 300) } : {}),
          status: 'aktif',
          parentUids: [],
          teacherUids: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          { uid: profile.uid, displayName: profile.displayName, role: profile.role },
          'TAMBAH_SISWA',
          'students',
          `Menambahkan siswa baru ${form.fullName} (${form.studentCode}).`,
          id
        );
        showToast('Siswa baru berhasil disimpan ke Firestore.');
      }
      setModalOpen(false);
    } catch (error) {
      try {
        handleFirestoreError(error, editing ? OperationType.UPDATE : OperationType.CREATE, `students/${id}`);
      } catch (wrapped) {
        showToast(formatReadableError(wrapped), 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (stu: Student) => {
    if (!profile || !isOwner) return;
    const nextStatus = stu.status === 'aktif' ? 'nonaktif' : 'aktif';
    try {
      await updateDoc(doc(db, 'students', stu.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(
        { uid: profile.uid, displayName: profile.displayName, role: profile.role },
        nextStatus === 'nonaktif' ? 'NONAKTIFKAN_SISWA' : 'AKTIFKAN_SISWA',
        'students',
        `Mengubah status siswa ${stu.fullName} menjadi ${nextStatus} (riwayat tetap tersimpan).`,
        stu.id
      );
      showToast(
        nextStatus === 'nonaktif'
          ? `${stu.fullName} dinonaktifkan. Seluruh riwayat tetap aman tersimpan.`
          : `${stu.fullName} diaktifkan kembali.`
      );
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    }
  };

  const handleExportCsv = () => {
    exportToCsv(
      'data-siswa-rz-bimbel.csv',
      ['Kode', 'Nama Lengkap', 'Kelas', 'Sekolah', 'Telepon', 'Status'],
      filtered.map((s) => [s.studentCode, s.fullName, s.grade, s.school || '', s.phone || '', s.status])
    );
  };

  if (data.loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Data Siswa" description="Memuat daftar siswa dari Cloud Firestore..." />
        <SkeletonRows rows={5} cols={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Siswa"
        description={
          isOwner
            ? 'Kelola data induk siswa. Siswa yang berhenti dinonaktifkan agar riwayat belajar dan transaksi tetap utuh.'
            : profile?.role === 'guru'
              ? 'Daftar siswa binaan yang ditugaskan kepada akun Guru Anda.'
              : 'Profil anak yang terhubung ke akun Orang Tua Anda.'
        }
        actions={
          <>
            {filtered.length > 0 && (
              <Button variant="secondary" onClick={handleExportCsv}>
                <Download className="w-4 h-4" />
                Ekspor CSV
              </Button>
            )}
            {isOwner && (
              <Button onClick={openCreate}>
                <Plus className="w-4 h-4" />
                Tambah Siswa
              </Button>
            )}
          </>
        }
      />

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-sm w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, kode, kelas, sekolah..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <SegmentedTabs
          active={statusFilter}
          onChange={setStatusFilter}
          items={[
            { id: 'aktif', label: 'Aktif', count: data.students.filter((s) => s.status === 'aktif').length },
            { id: 'nonaktif', label: 'Nonaktif', count: data.students.filter((s) => s.status === 'nonaktif').length },
            { id: 'semua', label: 'Semua', count: data.students.length },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Belum ada data siswa pada filter ini"
          description={
            isOwner
              ? 'Tambahkan siswa baru untuk mulai membuat paket les, jadwal, absensi, dan laporan perkembangan.'
              : 'Belum ada siswa yang dihubungkan dengan akun Anda oleh Owner.'
          }
          action={
            isOwner ? (
              <Button onClick={openCreate}>
                <Plus className="w-4 h-4" />
                Tambah Siswa
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Siswa</th>
                  <th className="px-5 py-3">Kode</th>
                  <th className="px-5 py-3">Kelas & Sekolah</th>
                  <th className="px-5 py-3">Akses Terhubung</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((stu) => (
                  <tr key={stu.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        {stu.photoUrl ? (
                          <img
                            src={stu.photoUrl}
                            alt={stu.fullName}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-teal-50 text-teal-800 text-xs font-semibold flex items-center justify-center shrink-0">
                            {stu.fullName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <button
                            type="button"
                            onClick={() => onOpenStudent(stu.id)}
                            className="font-medium text-slate-900 hover:text-teal-700 text-left cursor-pointer"
                          >
                            {stu.fullName}
                          </button>
                          <p className="text-xs text-slate-500">{stu.phone || 'Tanpa nomor HP'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-700 tabular-nums">
                      {stu.studentCode}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="text-slate-900">{stu.grade}</p>
                      <p className="text-xs text-slate-500">{stu.school || '-'}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 tabular-nums">
                      {stu.teacherUids?.length || 0} guru · {stu.parentUids?.length || 0} wali
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusText tone={stu.status === 'aktif' ? 'positive' : 'neutral'}>
                        {stu.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                      </StatusText>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => onOpenStudent(stu.id)}>
                          <Eye className="w-3.5 h-3.5" />
                          Buka Data
                        </Button>
                        {isOwner && (
                          <>
                            <Button variant="ghost" size="sm" onClick={() => setAccessStudent(stu)}>
                              <KeyRound className="w-3.5 h-3.5" />
                              Akses
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => openEdit(stu)}>
                              <Pencil className="w-3.5 h-3.5" />
                              Ubah
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => toggleStatus(stu)}
                              className={stu.status === 'aktif' ? 'text-red-700 hover:text-red-800 hover:bg-red-50' : 'text-teal-700'}
                            >
                              {stu.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Ubah Data Siswa' : 'Tambah Siswa Baru'}
        subtitle="Data disimpan langsung ke koleksi Cloud Firestore students."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {storageWarning && (
            <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800">
              {storageWarning}{' '}
              <a
                href={firebaseConsoleLinks.storage}
                target="_blank"
                rel="noreferrer"
                className="underline font-medium"
              >
                Buka Firebase Storage
              </a>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Kode Siswa" required>
              <input
                type="text"
                value={form.studentCode}
                onChange={(e) => setForm({ ...form, studentCode: e.target.value })}
                className={`${inputClass} font-mono`}
                maxLength={32}
                required
              />
            </Field>
            <Field label="Nama Lengkap" required>
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Contoh: Nadia Putri Azzahra"
                className={inputClass}
                maxLength={120}
                required
              />
            </Field>
            <Field label="Kelas / Jenjang" required>
              <input
                type="text"
                value={form.grade}
                onChange={(e) => setForm({ ...form, grade: e.target.value })}
                placeholder="Contoh: Kelas 8 SMP"
                className={inputClass}
                maxLength={40}
                required
              />
            </Field>
            <Field label="Asal Sekolah">
              <input
                type="text"
                value={form.school}
                onChange={(e) => setForm({ ...form, school: e.target.value })}
                placeholder="Contoh: SMP Negeri 2"
                className={inputClass}
                maxLength={120}
              />
            </Field>
            <Field label="Tanggal Lahir">
              <input
                type="date"
                value={form.birthDate}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label="No. Telepon / WA">
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="0812xxxxxxxx"
                className={inputClass}
                maxLength={32}
              />
            </Field>
          </div>

          <Field label="Alamat">
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className={inputClass}
              maxLength={300}
            />
          </Field>

          <Field label="Foto Siswa (Firebase Storage)" hint="Format JPG/PNG, maks. 5 MB.">
            <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 hover:bg-slate-50 cursor-pointer">
              <Upload className="w-4 h-4 text-slate-400" />
              <span className="truncate">{photoFile ? photoFile.name : 'Pilih foto siswa...'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
              />
            </label>
          </Field>

          <Field label="Catatan Belajar">
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Gaya belajar, fokus mata pelajaran, atau catatan khusus..."
              className={inputClass}
              maxLength={1000}
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Siswa'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Student Detail Modal */}
      <Modal
        open={Boolean(detailStudent)}
        title={detailStudent?.fullName || 'Detail Siswa'}
        subtitle={detailStudent ? `${detailStudent.studentCode} · ${detailStudent.grade}` : ''}
        maxWidth="max-w-2xl"
        onClose={() => setDetailStudent(null)}
      >
        {detailStudent && (
          <div className="space-y-6 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-5 border-b border-slate-100">
              <div>
                <p className="text-xs text-slate-500">Sekolah</p>
                <p className="text-slate-900 mt-0.5">{detailStudent.school || '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Telepon</p>
                <p className="text-slate-900 mt-0.5">{detailStudent.phone || '-'}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-slate-500">Alamat</p>
                <p className="text-slate-900 mt-0.5">{detailStudent.address || '-'}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-slate-500">Catatan</p>
                <p className="text-slate-700 mt-0.5">{detailStudent.notes || '-'}</p>
              </div>
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">
                Paket Belajar Terdaftar
              </h3>
              {data.enrollments.filter((e) => e.studentId === detailStudent.id).length === 0 ? (
                <p className="text-xs text-slate-500">Belum terdaftar pada paket belajar.</p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {data.enrollments
                    .filter((e) => e.studentId === detailStudent.id)
                    .map((enr) => (
                      <div key={enr.id} className="px-4 py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-slate-900 text-xs">{enr.packageName}</p>
                          <p className="text-[11px] text-slate-500">Status: {enr.status}</p>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-semibold text-teal-800">
                          Sisa {enr.remainingSessions}/{enr.totalSessions}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">
                  Riwayat Absensi
                </h3>
                {data.attendance.filter((a) => a.studentId === detailStudent.id).length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada absensi.</p>
                ) : (
                  <div className="space-y-2">
                    {data.attendance
                      .filter((a) => a.studentId === detailStudent.id)
                      .slice(0, 5)
                      .map((a) => (
                        <div key={a.id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                          <span className="text-slate-700">{formatDate(a.sessionDate)} · {a.subject}</span>
                          <StatusText tone={a.status === 'hadir' ? 'positive' : a.status === 'alpa' ? 'danger' : 'warning'}>
                            {ATTENDANCE_LABELS[a.status]}
                          </StatusText>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">
                  Evaluasi Terakhir
                </h3>
                {data.reports.filter((r) => r.studentId === detailStudent.id).length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada evaluasi.</p>
                ) : (
                  <div className="space-y-2">
                    {data.reports
                      .filter((r) => r.studentId === detailStudent.id)
                      .slice(0, 5)
                      .map((r) => (
                        <div key={r.id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                          <span className="text-slate-700 truncate max-w-[160px]">{r.topic}</span>
                          <span className="font-mono tabular-nums text-slate-900 font-medium">
                            {r.score} · {COMPREHENSION_LABELS[r.comprehension]}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {isOwner && (
        <StudentAccessModal
          student={accessStudent}
          data={data}
          onClose={() => setAccessStudent(null)}
        />
      )}
    </div>
  );
}
