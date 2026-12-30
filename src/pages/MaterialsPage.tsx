import React, { useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { ExternalLink, FileText, Plus, Search, Upload } from 'lucide-react';
import {
  createSafeId,
  db,
  firebaseConsoleLinks,
  formatReadableError,
  uploadFileToStorage,
} from '../lib/firebase';
import { formatDateTime, formatFileSize } from '../lib/format';
import { createMaterialRecord } from '../lib/services';
import { useAuth } from '../components/AuthContext';
import { useToast } from '../components/ToastContext';
import {
  Button,
  EmptyState,
  Field,
  inputClass,
  Modal,
  PageHeader,
  StatusText,
} from '../components/ui/Primitives';
import type { BimbelDataState } from '../hooks/useBimbelData';
import { SUBJECT_OPTIONS, type MaterialVisibility } from '../types/models';

export function MaterialsPage({ data }: { data: BimbelDataState }) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const canUpload = profile?.role === 'owner' || profile?.role === 'guru';

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [form, setForm] = useState({
    title: '',
    description: '',
    subject: 'Matematika',
    grade: 'SMP',
    fileUrl: '',
    visibility: 'semua' as MaterialVisibility,
    targetStudentId: '',
  });

  const activeMaterials = data.materials.filter((m) => {
    if (m.status !== 'aktif') return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.title.toLowerCase().includes(q) ||
      m.subject.toLowerCase().includes(q) ||
      (m.description || '').toLowerCase().includes(q)
    );
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !form.title.trim()) return;

    setSaving(true);
    setStorageWarning(null);
    const tempId = createSafeId('mat');

    try {
      let fileUrl = form.fileUrl.trim();
      let storagePath = '';
      let fileName = '';
      let fileSize: number | undefined;
      let fileType = '';

      if (selectedFile) {
        try {
          const uploaded = await uploadFileToStorage('materials', tempId, selectedFile);
          fileUrl = uploaded.url;
          storagePath = uploaded.path;
          fileName = uploaded.fileName;
          fileSize = uploaded.fileSize;
          fileType = uploaded.fileType;
        } catch (err) {
          setStorageWarning(
            `File belum dapat diunggah ke Firebase Storage (${formatReadableError(err)}). Anda dapat mengaktifkan Storage di Console atau menempelkan tautan materi (Google Drive/PDF).`
          );
          if (!fileUrl) {
            setSaving(false);
            return;
          }
        }
      }

      let targetParentUids: string[] = [];
      if (form.visibility === 'tertentu' && form.targetStudentId) {
        const stu = data.students.find((s) => s.id === form.targetStudentId);
        targetParentUids = stu?.parentUids || [];
      }

      await createMaterialRecord(
        { uid: profile.uid, displayName: profile.displayName, role: profile.role },
        {
          title: form.title,
          description: form.description,
          subject: form.subject,
          grade: form.grade,
          fileUrl: fileUrl || undefined,
          storagePath: storagePath || undefined,
          fileName: fileName || undefined,
          fileSize,
          fileType: fileType || undefined,
          visibility: form.visibility,
          parentUids: targetParentUids,
        }
      );

      showToast('Materi digital berhasil diterbitkan ke perpustakaan.');
      setModalOpen(false);
      setSelectedFile(null);
      setForm({
        title: '',
        description: '',
        subject: 'Matematika',
        grade: 'SMP',
        fileUrl: '',
        visibility: 'semua',
        targetStudentId: '',
      });
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const archiveMaterial = async (id: string) => {
    try {
      await updateDoc(doc(db, 'learning_materials', id), {
        status: 'nonaktif',
        updatedAt: serverTimestamp(),
      });
      showToast('Materi diarsipkan dari perpustakaan.');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Perpustakaan Materi Digital"
        description="Modul, ringkasan, dan latihan soal yang tersinkron real-time sesuai hak akses pengguna."
        actions={
          canUpload ? (
            <Button
              onClick={() => {
                setStorageWarning(null);
                setModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
              Unggah Materi
            </Button>
          ) : undefined
        }
      />

      {/* Cheerful Study Materials Banner */}
      <div className="relative h-44 sm:h-52 rounded-2xl overflow-hidden bg-sky-100 border border-slate-200 shadow-xs">
        <img
          src="/src/assets/images/rz_cheerful_library_1798593356585.jpg"
          alt="Ilustrasi ceria perpustakaan materi belajar digital RZ Bimbel"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-900/70 via-slate-900/35 to-transparent flex items-end p-6">
          <div className="text-white max-w-md">
            <h2 className="font-display text-lg sm:text-xl font-semibold">
              Koleksi Modul & Latihan
            </h2>
            <p className="text-xs text-sky-50 mt-1">
              {activeMaterials.length} materi aktif siap menemani belajar hari ini.
            </p>
          </div>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari judul atau mata pelajaran..."
          className={`${inputClass} pl-9`}
        />
      </div>

      {activeMaterials.length === 0 ? (
        <EmptyState
          title="Belum ada materi digital"
          description="Unggah modul PDF, catatan ringkas, atau tautan tugas agar dapat diakses oleh Guru dan Orang Tua sesuai izin."
          action={
            canUpload ? (
              <Button onClick={() => setModalOpen(true)}>
                <Plus className="w-4 h-4" />
                Unggah Materi Pertama
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {activeMaterials.map((mat) => (
            <div
              key={mat.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {mat.subject} · {mat.grade || 'Umum'}
                  </span>
                  <StatusText tone="neutral">
                    {mat.visibility === 'semua'
                      ? 'Semua'
                      : mat.visibility === 'guru'
                        ? 'Khusus Guru'
                        : 'Siswa Tertentu'}
                  </StatusText>
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 mt-2 leading-snug">
                  {mat.title}
                </h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed line-clamp-3">
                  {mat.description || 'Materi pendukung sesi bimbingan belajar.'}
                </p>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="truncate">{mat.uploaderName}</span>
                  <span className="tabular-nums shrink-0">
                    {mat.fileSize ? formatFileSize(mat.fileSize) : formatDateTime(mat.createdAt)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {mat.fileUrl ? (
                    <a
                      href={mat.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Buka / Unduh
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                      <FileText className="w-3.5 h-3.5" />
                      Tanpa lampiran
                    </span>
                  )}
                  {(profile?.role === 'owner' || mat.uploaderUid === profile?.uid) && (
                    <Button variant="ghost" size="sm" onClick={() => archiveMaterial(mat.id)}>
                      Arsipkan
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        title="Unggah Materi Digital"
        subtitle="File disimpan ke Firebase Storage, metadata & hak akses disimpan ke Cloud Firestore."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {storageWarning && (
            <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800 leading-relaxed">
              {storageWarning}{' '}
              <a
                href={firebaseConsoleLinks.storage}
                target="_blank"
                rel="noreferrer"
                className="underline font-medium"
              >
                Aktifkan Storage
              </a>
            </div>
          )}

          <Field label="Judul Materi" required>
            <input
              className={inputClass}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Contoh: Modul Aljabar Linear Bab 3"
              required
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Mata Pelajaran" required>
              <select
                className={inputClass}
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
              >
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Jenjang / Kelas">
              <input
                className={inputClass}
                value={form.grade}
                onChange={(e) => setForm({ ...form, grade: e.target.value })}
                placeholder="Contoh: Kelas 8 SMP"
              />
            </Field>
          </div>
          <Field label="Hak Akses Materi" required>
            <select
              className={inputClass}
              value={form.visibility}
              onChange={(e) => setForm({ ...form, visibility: e.target.value as MaterialVisibility })}
            >
              <option value="semua">Semua (Owner, Guru & Orang Tua)</option>
              <option value="guru">Khusus Guru & Owner</option>
              <option value="tertentu">Siswa Tertentu</option>
            </select>
          </Field>
          {form.visibility === 'tertentu' && (
            <Field label="Pilih Siswa Tujuan" required>
              <select
                className={inputClass}
                value={form.targetStudentId}
                onChange={(e) => setForm({ ...form, targetStudentId: e.target.value })}
                required
              >
                <option value="">-- Pilih siswa --</option>
                {data.students.filter((s) => s.status === 'aktif').map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Unggah File (Firebase Storage)" hint="PDF, dokumen, atau gambar maks. 20 MB.">
            <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 hover:bg-slate-50 cursor-pointer">
              <Upload className="w-4 h-4 text-slate-400" />
              <span className="truncate">{selectedFile ? selectedFile.name : 'Pilih file materi...'}</span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
            </label>
          </Field>
          <Field label="Atau Tautan Materi (Google Drive / URL Eksternal)">
            <input
              type="url"
              className={inputClass}
              value={form.fileUrl}
              onChange={(e) => setForm({ ...form, fileUrl: e.target.value })}
              placeholder="https://..."
            />
          </Field>
          <Field label="Deskripsi">
            <textarea
              rows={2}
              className={inputClass}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Mengunggah...' : 'Terbitkan Materi'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
