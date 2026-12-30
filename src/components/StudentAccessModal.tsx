import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  MessageCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { buildStudentUrl } from '../lib/portals';
import { formatReadableError } from '../lib/firebase';
import {
  createNotification,
  syncStudentAccessUids,
  updateUserRoleByOwner,
  writeAuditLog,
} from '../lib/services';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { Button, Field, inputClass, Modal } from './ui/Primitives';
import type { BimbelDataState } from '../hooks/useBimbelData';
import { ROLE_LABELS, type Student } from '../types/models';

export function StudentAccessModal({
  student,
  data,
  onClose,
}: {
  student: Student | null;
  data: BimbelDataState;
  onClose: () => void;
}) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [grantType, setGrantType] = useState<'orang_tua' | 'guru'>('orang_tua');
  const [selectedUid, setSelectedUid] = useState('');
  const [manualUid, setManualUid] = useState('');
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const liveStudent = useMemo(
    () => (student ? data.students.find((s) => s.id === student.id) || student : null),
    [data.students, student]
  );

  if (!liveStudent) return null;

  const studentUrl = buildStudentUrl(liveStudent.id);
  const waMessage = `Halo Bapak/Ibu, berikut tautan khusus untuk membuka data belajar ${liveStudent.fullName} (${liveStudent.grade}) di RZ Bimbel: ${studentUrl}\n\nSilakan masuk menggunakan akun Google yang telah didaftarkan dan diberi akses.`;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  const resolveUserLabel = (uid: string) => {
    const u = data.users.find((item) => item.uid === uid);
    if (u) return { name: u.displayName, email: u.email, role: ROLE_LABELS[u.role] };
    const t = data.teachers.find((item) => item.teacherUid === uid);
    if (t) return { name: t.fullName, email: t.email || '', role: 'Guru' };
    const p = data.parents.find((item) => item.parentUid === uid);
    if (p) return { name: p.fullName, email: p.email || '', role: 'Wali Murid' };
    return { name: `Akun ${uid.slice(0, 10)}…`, email: uid, role: 'Terhubung' };
  };

  const handleGrantAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    const targetUid = (manualUid.trim() || selectedUid.trim()).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!targetUid) {
      showToast('Pilih akun pengguna atau masukkan UID Firebase.', 'error');
      return;
    }

    setSaving(true);
    try {
      const targetUser = data.users.find((u) => u.uid === targetUid);
      // Automatically activate pending users with the selected role so they can immediately open the link
      if (targetUser && targetUser.role === 'pending') {
        await updateUserRoleByOwner(
          { uid: profile.uid, displayName: profile.displayName, role: profile.role },
          targetUser,
          { role: grantType, status: 'aktif' }
        );
      }

      const nextParents =
        grantType === 'orang_tua'
          ? [...(liveStudent.parentUids || []), targetUid]
          : liveStudent.parentUids || [];
      const nextTeachers =
        grantType === 'guru'
          ? [...(liveStudent.teacherUids || []), targetUid]
          : liveStudent.teacherUids || [];

      await syncStudentAccessUids(liveStudent.id, nextParents, nextTeachers);

      await createNotification({
        recipientUid: targetUid,
        title: `Akses Data Siswa Diberikan: ${liveStudent.fullName}`,
        message: `Anda sekarang dapat membuka data belajar, absensi, dan perkembangan ${liveStudent.fullName} melalui tautan khusus siswa.`,
        type: 'sistem',
        relatedId: liveStudent.id,
        relatedCollection: 'students',
      });

      await writeAuditLog(
        { uid: profile.uid, displayName: profile.displayName, role: profile.role },
        'BERI_AKSES_SISWA',
        'students',
        `Memberikan akses ${grantType === 'guru' ? 'Guru' : 'Wali Murid'} ke data siswa ${liveStudent.fullName} (${targetUser?.email || targetUid}).`,
        liveStudent.id
      );

      showToast(`Akses ke data ${liveStudent.fullName} berhasil diberikan & disinkronkan.`);
      setSelectedUid('');
      setManualUid('');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (uid: string, kind: 'orang_tua' | 'guru') => {
    if (!profile) return;
    setSaving(true);
    try {
      const nextParents =
        kind === 'orang_tua'
          ? (liveStudent.parentUids || []).filter((id) => id !== uid)
          : liveStudent.parentUids || [];
      const nextTeachers =
        kind === 'guru'
          ? (liveStudent.teacherUids || []).filter((id) => id !== uid)
          : liveStudent.teacherUids || [];

      await syncStudentAccessUids(liveStudent.id, nextParents, nextTeachers);

      await writeAuditLog(
        { uid: profile.uid, displayName: profile.displayName, role: profile.role },
        'CABUT_AKSES_SISWA',
        'students',
        `Mencabut akses ${kind === 'guru' ? 'Guru' : 'Wali Murid'} (${uid}) dari data siswa ${liveStudent.fullName}.`,
        liveStudent.id
      );
      showToast('Akses dicabut dan disinkronkan ke seluruh dokumen siswa.');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const candidateUsers = data.users.filter((u) => {
    if (u.role === 'owner' || u.status !== 'aktif') return false;
    if (grantType === 'guru') {
      return (u.role === 'guru' || u.role === 'pending') && !(liveStudent.teacherUids || []).includes(u.uid);
    }
    return (
      (u.role === 'orang_tua' || u.role === 'pending') &&
      !(liveStudent.parentUids || []).includes(u.uid)
    );
  });

  return (
    <Modal
      open={Boolean(student)}
      onClose={onClose}
      title={`Akses Data Siswa — ${liveStudent.fullName}`}
      subtitle={`${liveStudent.studentCode} · ${liveStudent.grade}. Pengaturan ini langsung menyinkronkan aturan keamanan Cloud Firestore.`}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-6">
        {/* Direct Share Link */}
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <KeyRound className="w-4 h-4 text-teal-700" />
            Tautan Langsung Data Siswa
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Hanya <strong>Owner</strong>, <strong>Guru</strong>, dan <strong>Wali Murid</strong>{' '}
            yang tercantum di daftar izin di bawah yang dapat membuka tautan ini.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              readOnly
              value={studentUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 px-3 py-2 text-xs font-mono text-slate-700 bg-white border border-slate-200 rounded-lg"
            />
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => copyText('url', studentUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                {copiedKey === 'url' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedKey === 'url' ? 'Disalin' : 'Salin Link'}
              </button>
              <button
                type="button"
                onClick={() => copyText('wa', waMessage)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                {copiedKey === 'wa' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <MessageCircle className="w-3.5 h-3.5" />
                )}
                {copiedKey === 'wa' ? 'Teks Disalin' : 'Pesan WA'}
              </button>
            </div>
          </div>
        </div>

        {/* Grant Access Form */}
        <form onSubmit={handleGrantAccess} className="space-y-4 pb-5 border-b border-slate-100">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Berikan Akses Akun Baru
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Jenis Akses" required>
              <select
                className={inputClass}
                value={grantType}
                onChange={(e) => {
                  setGrantType(e.target.value as 'orang_tua' | 'guru');
                  setSelectedUid('');
                }}
              >
                <option value="orang_tua">Wali Murid (Lihat & Bayar)</option>
                <option value="guru">Guru (Absensi & Evaluasi)</option>
              </select>
            </Field>
            <Field label="Pilih Akun Google Terdaftar">
              <select
                className={inputClass}
                value={selectedUid}
                onChange={(e) => setSelectedUid(e.target.value)}
              >
                <option value="">-- Pilih akun terdaftar --</option>
                {candidateUsers.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.email}){u.role === 'pending' ? ' · Pending' : ''}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field
            label="Atau Masukkan UID Firebase Manual"
            hint="Gunakan bila akun belum muncul di pilihan di atas. Akun pending otomatis diaktifkan ke peran yang dipilih."
          >
            <input
              className={`${inputClass} font-mono`}
              value={manualUid}
              onChange={(e) => setManualUid(e.target.value)}
              placeholder="Contoh: x8K92mLq..."
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" disabled={saving}>
              <Plus className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Berikan Akses Siswa'}
            </Button>
          </div>
        </form>

        {/* Current Access Lists */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">
              Akses Wali Murid ({liveStudent.parentUids?.length || 0}/5)
            </h3>
            {(liveStudent.parentUids || []).length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada wali murid yang diberi akses.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {(liveStudent.parentUids || []).map((uid) => {
                  const info = resolveUserLabel(uid);
                  return (
                    <div key={uid} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">{info.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">{info.email}</p>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleRevoke(uid, 'orang_tua')}
                        className="p-1.5 text-red-700 hover:bg-red-50 rounded-md cursor-pointer shrink-0"
                        title="Cabut akses"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-2">
              Akses Guru ({liveStudent.teacherUids?.length || 0}/10)
            </h3>
            {(liveStudent.teacherUids || []).length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada guru yang diberi akses.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {(liveStudent.teacherUids || []).map((uid) => {
                  const info = resolveUserLabel(uid);
                  return (
                    <div key={uid} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">{info.name}</p>
                        <p className="text-[11px] text-slate-500 truncate">{info.email}</p>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleRevoke(uid, 'guru')}
                        className="p-1.5 text-red-700 hover:bg-red-50 rounded-md cursor-pointer shrink-0"
                        title="Cabut akses"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
