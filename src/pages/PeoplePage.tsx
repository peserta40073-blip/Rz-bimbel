import React, { useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  KeyRound,
  Link2,
  Lock,
  Plus,
  Power,
  RotateCcw,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { createSafeId, db, formatReadableError } from '../lib/firebase';
import { clip, formatDateTime } from '../lib/format';
import {
  deleteAllowedEmailAndAccess,
  deleteUserAccountByOwner,
  normalizeEmail,
  registerAllowedEmail,
  resetUserAccessByOwner,
  sendUserPasswordReset,
  syncStudentAccessUids,
  updateAllowedEmailRoleAndStatus,
  updateUserRoleByOwner,
  writeAuditLog,
} from '../lib/services';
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
import {
  BOOTSTRAPPED_OWNER_EMAIL,
  ROLE_LABELS,
  SUBJECT_OPTIONS,
  type AllowedEmailEntry,
  type AllowedEmailRole,
  type UserProfile,
  type UserRole,
} from '../types/models';

type PeopleTab = 'email_terdaftar' | 'guru' | 'wali' | 'relasi' | 'akun';

type ConfirmAction =
  | { kind: 'delete_email'; entry: AllowedEmailEntry }
  | { kind: 'reset_access'; entry: AllowedEmailEntry }
  | { kind: 'delete_user'; user: UserProfile };

export function PeoplePage({ data }: { data: BimbelDataState }) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<PeopleTab>('email_terdaftar');

  // Register allowed email modal
  const [registerModal, setRegisterModal] = useState(false);
  const [rForm, setRForm] = useState<{
    displayName: string;
    email: string;
    role: AllowedEmailRole;
    phone: string;
    notes: string;
    linkedTeacherId: string;
    linkedParentId: string;
  }>({
    displayName: '',
    email: '',
    role: 'guru',
    phone: '',
    notes: '',
    linkedTeacherId: '',
    linkedParentId: '',
  });

  // Edit allowed email modal
  const [editingEmail, setEditingEmail] = useState<AllowedEmailEntry | null>(null);
  const [eForm, setEForm] = useState<{
    displayName: string;
    role: AllowedEmailRole;
    status: 'aktif' | 'nonaktif';
    phone: string;
    notes: string;
    linkedTeacherId: string;
    linkedParentId: string;
  }>({
    displayName: '',
    role: 'guru',
    status: 'aktif',
    phone: '',
    notes: '',
    linkedTeacherId: '',
    linkedParentId: '',
  });

  // Confirmation modal for destructive / reset actions
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  // Teacher modal
  const [teacherModal, setTeacherModal] = useState(false);
  const [tForm, setTForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    education: '',
    subjects: ['Matematika'] as string[],
    teacherUid: '',
  });

  // Parent modal
  const [parentModal, setParentModal] = useState(false);
  const [pForm, setPForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    address: '',
    relation: 'Ibu',
    parentUid: '',
  });

  // Link modal
  const [linkTeacherModal, setLinkTeacherModal] = useState(false);
  const [ltForm, setLtForm] = useState({ teacherId: '', studentId: '', subject: 'Matematika' });

  const [linkParentModal, setLinkParentModal] = useState(false);
  const [lpForm, setLpForm] = useState({ parentId: '', studentId: '', relationship: 'Orang Tua' });

  // Account Role modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [uForm, setUForm] = useState<{
    role: Exclude<UserRole, 'owner'>;
    status: 'aktif' | 'nonaktif';
    teacherId: string;
    parentId: string;
  }>({ role: 'orang_tua', status: 'aktif', teacherId: '', parentId: '' });

  const [saving, setSaving] = useState(false);

  const actor = profile
    ? { uid: profile.uid, displayName: profile.displayName, role: profile.role }
    : null;

  const isPrimaryOwnerRow = (email?: string) =>
    normalizeEmail(email || '') === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();

  // ---------- Handlers: Allowed Emails ----------
  const handleRegisterEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    setSaving(true);
    try {
      await registerAllowedEmail(actor, rForm);
      showToast(`Email ${normalizeEmail(rForm.email)} berhasil didaftarkan sebagai ${rForm.role === 'guru' ? 'Guru' : 'Orang Tua'}.`);
      setRegisterModal(false);
      setRForm({
        displayName: '',
        email: '',
        role: 'guru',
        phone: '',
        notes: '',
        linkedTeacherId: '',
        linkedParentId: '',
      });
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEditedEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !editingEmail) return;
    setSaving(true);
    try {
      await updateAllowedEmailRoleAndStatus(actor, editingEmail, eForm);
      showToast(`Akses untuk ${editingEmail.email} berhasil diperbarui.`);
      setEditingEmail(null);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEmailStatus = async (entry: AllowedEmailEntry) => {
    if (!actor) return;
    const nextStatus = entry.status === 'aktif' ? 'nonaktif' : 'aktif';
    try {
      await updateAllowedEmailRoleAndStatus(actor, entry, {
        role: entry.role,
        status: nextStatus,
        linkedTeacherId: entry.linkedTeacherId || '',
        linkedParentId: entry.linkedParentId || '',
      });
      showToast(
        nextStatus === 'aktif'
          ? `Akses ${entry.email} diaktifkan kembali.`
          : `Akses ${entry.email} dinonaktifkan.`
      );
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    }
  };

  const handleSendPasswordReset = async (email: string, allowedDocId?: string) => {
    if (!actor) return;
    setSaving(true);
    try {
      await sendUserPasswordReset(actor, email, allowedDocId);
      showToast(`Tautan reset kata sandi telah dikirim ke ${normalizeEmail(email)}.`);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const executeConfirmAction = async () => {
    if (!actor || !confirmAction) return;
    setSaving(true);
    try {
      if (confirmAction.kind === 'delete_email') {
        await deleteAllowedEmailAndAccess(actor, confirmAction.entry);
        showToast(`Email ${confirmAction.entry.email} dan akses masuknya telah dihapus.`);
      } else if (confirmAction.kind === 'reset_access') {
        await resetUserAccessByOwner(actor, confirmAction.entry);
        showToast(`Akses ${confirmAction.entry.email} direset. Pengguna perlu masuk ulang untuk verifikasi.`);
      } else if (confirmAction.kind === 'delete_user') {
        await deleteUserAccountByOwner(actor, confirmAction.user);
        showToast(`Akun ${confirmAction.user.email} beserta izin masuknya telah dihapus.`);
      }
      setConfirmAction(null);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  // ---------- Handlers: Teachers / Parents / Links ----------
  const saveTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !tForm.fullName.trim()) return;
    setSaving(true);
    const id = createSafeId('tea');
    try {
      await setDoc(doc(db, 'teachers', id), {
        fullName: clip(tForm.fullName, 120),
        email: clip(tForm.email, 180),
        phone: clip(tForm.phone, 32),
        education: clip(tForm.education, 160),
        subjects: tForm.subjects.slice(0, 10),
        ...(tForm.teacherUid.trim() ? { teacherUid: clip(tForm.teacherUid, 128) } : {}),
        status: 'aktif',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(actor, 'TAMBAH_GURU', 'teachers', `Menambahkan profil guru ${tForm.fullName}.`, id);
      showToast('Profil guru tersimpan ke Firestore.');
      setTeacherModal(false);
      setTForm({ fullName: '', email: '', phone: '', education: '', subjects: ['Matematika'], teacherUid: '' });
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !pForm.fullName.trim()) return;
    setSaving(true);
    const id = createSafeId('par');
    try {
      await setDoc(doc(db, 'parents', id), {
        fullName: clip(pForm.fullName, 120),
        email: clip(pForm.email, 180),
        phone: clip(pForm.phone, 32),
        address: clip(pForm.address, 300),
        relation: clip(pForm.relation, 40),
        ...(pForm.parentUid.trim() ? { parentUid: clip(pForm.parentUid, 128) } : {}),
        status: 'aktif',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(actor, 'TAMBAH_WALI', 'parents', `Menambahkan profil orang tua ${pForm.fullName}.`, id);
      showToast('Profil orang tua tersimpan ke Firestore.');
      setParentModal(false);
      setPForm({ fullName: '', email: '', phone: '', address: '', relation: 'Ibu', parentUid: '' });
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveTeacherLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const teacher = data.teachers.find((t) => t.id === ltForm.teacherId);
    const student = data.students.find((s) => s.id === ltForm.studentId);
    if (!teacher || !student) {
      showToast('Pilih guru dan siswa terlebih dahulu.', 'error');
      return;
    }
    setSaving(true);
    try {
      const id = createSafeId('tsl');
      await setDoc(doc(db, 'teacher_students', id), {
        teacherId: teacher.id,
        ...(teacher.teacherUid ? { teacherUid: teacher.teacherUid } : {}),
        studentId: student.id,
        teacherName: clip(teacher.fullName, 120),
        studentName: clip(student.fullName, 120),
        subject: clip(ltForm.subject, 80),
        status: 'aktif',
        createdAt: serverTimestamp(),
      });

      if (teacher.teacherUid) {
        await syncStudentAccessUids(student.id, student.parentUids || [], [
          ...(student.teacherUids || []),
          teacher.teacherUid,
        ]);
      }

      await writeAuditLog(
        actor,
        'RELASI_GURU_SISWA',
        'teacher_students',
        `Menugaskan guru ${teacher.fullName} untuk siswa ${student.fullName} (${ltForm.subject}).`,
        id
      );
      showToast('Penugasan guru dan hak akses Firestore disinkronkan.');
      setLinkTeacherModal(false);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveParentLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const parent = data.parents.find((p) => p.id === lpForm.parentId);
    const student = data.students.find((s) => s.id === lpForm.studentId);
    if (!parent || !student) {
      showToast('Pilih orang tua dan siswa terlebih dahulu.', 'error');
      return;
    }
    setSaving(true);
    try {
      const id = createSafeId('spl');
      await setDoc(doc(db, 'student_parents', id), {
        studentId: student.id,
        parentId: parent.id,
        ...(parent.parentUid ? { parentUid: parent.parentUid } : {}),
        studentName: clip(student.fullName, 120),
        parentName: clip(parent.fullName, 120),
        relationship: clip(lpForm.relationship || parent.relation || 'Orang Tua', 40),
        isPrimary: true,
        createdAt: serverTimestamp(),
      });

      if (parent.parentUid) {
        await syncStudentAccessUids(
          student.id,
          [...(student.parentUids || []), parent.parentUid],
          student.teacherUids || []
        );
      }

      await writeAuditLog(
        actor,
        'RELASI_WALI_SISWA',
        'student_parents',
        `Menghubungkan orang tua ${parent.fullName} dengan siswa ${student.fullName}.`,
        id
      );
      showToast('Relasi orang tua–siswa dan hak akses disinkronkan.');
      setLinkParentModal(false);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeTeacherLink = async (linkId: string, studentId: string, teacherUid?: string) => {
    if (!actor) return;
    try {
      await deleteDoc(doc(db, 'teacher_students', linkId));
      const student = data.students.find((s) => s.id === studentId);
      if (student && teacherUid) {
        await syncStudentAccessUids(
          studentId,
          student.parentUids || [],
          (student.teacherUids || []).filter((uid) => uid !== teacherUid)
        );
      }
      await writeAuditLog(actor, 'HAPUS_RELASI_GURU', 'teacher_students', `Melepas penugasan guru dari siswa.`, linkId);
      showToast('Penugasan guru dilepas.');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    }
  };

  const removeParentLink = async (linkId: string, studentId: string, parentUid?: string) => {
    if (!actor) return;
    try {
      await deleteDoc(doc(db, 'student_parents', linkId));
      const student = data.students.find((s) => s.id === studentId);
      if (student && parentUid) {
        await syncStudentAccessUids(
          studentId,
          (student.parentUids || []).filter((uid) => uid !== parentUid),
          student.teacherUids || []
        );
      }
      await writeAuditLog(actor, 'HAPUS_RELASI_WALI', 'student_parents', `Melepas relasi orang tua dari siswa.`, linkId);
      showToast('Relasi orang tua dilepas.');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    }
  };

  const saveUserRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !editingUser) return;
    setSaving(true);
    try {
      await updateUserRoleByOwner(actor, editingUser, uForm);
      showToast(`Hak akses ${editingUser.displayName} berhasil diperbarui.`);
      setEditingUser(null);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleTeacherStatus = async (id: string, current: 'aktif' | 'nonaktif') => {
    try {
      await updateDoc(doc(db, 'teachers', id), {
        status: current === 'aktif' ? 'nonaktif' : 'aktif',
        updatedAt: serverTimestamp(),
      });
      showToast('Status guru diperbarui.');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    }
  };

  const toggleParentStatus = async (id: string, current: 'aktif' | 'nonaktif') => {
    try {
      await updateDoc(doc(db, 'parents', id), {
        status: current === 'aktif' ? 'nonaktif' : 'aktif',
        updatedAt: serverTimestamp(),
      });
      showToast('Status orang tua diperbarui.');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Guru, Wali & Hak Akses"
        description="Daftarkan email Guru & Orang Tua yang diizinkan masuk, atur peran, nonaktifkan atau reset akses pengguna."
        actions={
          tab === 'email_terdaftar' ? (
            <Button onClick={() => setRegisterModal(true)}>
              <UserPlus className="w-4 h-4" />
              Daftarkan Email
            </Button>
          ) : tab === 'guru' ? (
            <Button onClick={() => setTeacherModal(true)}>
              <Plus className="w-4 h-4" />
              Tambah Guru
            </Button>
          ) : tab === 'wali' ? (
            <Button onClick={() => setParentModal(true)}>
              <Plus className="w-4 h-4" />
              Tambah Orang Tua
            </Button>
          ) : tab === 'relasi' ? (
            <>
              <Button variant="secondary" onClick={() => setLinkParentModal(true)}>
                <Link2 className="w-4 h-4" />
                Hubungkan Wali
              </Button>
              <Button onClick={() => setLinkTeacherModal(true)}>
                <Link2 className="w-4 h-4" />
                Tugaskan Guru
              </Button>
            </>
          ) : undefined
        }
      />

      {/* Primary Owner Lock Notice */}
      <div className="bg-sky-50/70 border border-sky-200/80 rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 mt-0.5">
            <Lock className="w-4 h-4" />
          </div>
          <div className="text-xs text-sky-950 leading-relaxed">
            <p className="font-semibold">
              Akun Owner Utama Terkunci:{' '}
              <span className="font-mono font-medium">{BOOTSTRAPPED_OWNER_EMAIL}</span>
            </p>
            <p className="text-sky-800 mt-0.5">
              Hanya email Guru dan Orang Tua yang didaftarkan di bawah (status Aktif) yang dapat
              masuk ke sistem. Akun Owner tidak dapat dibuat atau digandakan oleh pengguna lain.
            </p>
          </div>
        </div>
      </div>

      <SegmentedTabs
        active={tab}
        onChange={setTab}
        items={[
          { id: 'email_terdaftar', label: 'Email Terdaftar', count: data.allowedEmails.length },
          { id: 'guru', label: 'Data Guru', count: data.teachers.length },
          { id: 'wali', label: 'Orang Tua / Wali', count: data.parents.length },
          {
            id: 'relasi',
            label: 'Relasi Siswa',
            count: data.teacherStudents.length + data.studentParents.length,
          },
          { id: 'akun', label: 'Akun Aktif', count: data.users.length },
        ]}
      />

      {/* Tab Email Terdaftar (Owner Allowlist) */}
      {tab === 'email_terdaftar' &&
        (data.allowedEmails.length === 0 ? (
          <EmptyState
            showImage
            title="Belum ada email Guru atau Orang Tua terdaftar"
            description="Daftarkan email aktif milik Guru atau Orang Tua Murid agar mereka dapat masuk ke portal RZ Bimbel sesuai perannya."
            action={
              <Button onClick={() => setRegisterModal(true)}>
                <UserPlus className="w-4 h-4" />
                Daftarkan Email Pertama
              </Button>
            }
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-sky-50/60 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Pengguna &amp; Email</th>
                  <th className="px-5 py-3">Peran</th>
                  <th className="px-5 py-3">Status Login</th>
                  <th className="px-5 py-3">Akses</th>
                  <th className="px-5 py-3 text-right">Kelola</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.allowedEmails.map((entry) => (
                  <tr key={entry.id} className="hover:bg-sky-50/30">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{entry.displayName}</p>
                      <p className="font-mono text-xs text-slate-500">{entry.email}</p>
                      {(entry.phone || entry.notes) && (
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate max-w-xs">
                          {[entry.phone, entry.notes].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {entry.role === 'guru' ? 'Guru' : 'Orang Tua'}
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      {entry.linkedUid ? (
                        <div>
                          <span className="font-medium text-emerald-700">Sudah Masuk</span>
                          <p className="font-mono text-[11px] text-slate-400">
                            {entry.linkedUid.slice(0, 10)}…
                          </p>
                        </div>
                      ) : (
                        <span className="text-slate-500">Belum masuk</span>
                      )}
                      {entry.passwordResetRequestedAt && (
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          Reset: {formatDateTime(entry.passwordResetRequestedAt)}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusText tone={entry.status === 'aktif' ? 'positive' : 'danger'}>
                        {entry.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                      </StatusText>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingEmail(entry);
                            setEForm({
                              displayName: entry.displayName,
                              role: entry.role,
                              status: entry.status,
                              phone: entry.phone || '',
                              notes: entry.notes || '',
                              linkedTeacherId: entry.linkedTeacherId || '',
                              linkedParentId: entry.linkedParentId || '',
                            });
                          }}
                          title="Ubah peran, status, atau tautan profil"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          Atur
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleToggleEmailStatus(entry)}
                          title={entry.status === 'aktif' ? 'Nonaktifkan akses' : 'Aktifkan akses'}
                          className={
                            entry.status === 'aktif'
                              ? 'text-amber-700 hover:bg-amber-50'
                              : 'text-emerald-700 hover:bg-emerald-50'
                          }
                        >
                          <Power className="w-3.5 h-3.5" />
                          {entry.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleSendPasswordReset(entry.email, entry.id)}
                          disabled={saving}
                          title="Kirim tautan reset kata sandi ke email"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Sandi
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmAction({ kind: 'reset_access', entry })}
                          title="Putuskan sesi & wajibkan verifikasi ulang saat login berikutnya"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Reset
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmAction({ kind: 'delete_email', entry })}
                          className="text-rose-700 hover:bg-rose-50"
                          title="Hapus email dan cabut akses masuk"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {/* Tab Guru */}
      {tab === 'guru' &&
        (data.teachers.length === 0 ? (
          <EmptyState
            showImage
            title="Belum ada data guru"
            description="Tambahkan profil guru pengajar, lalu daftarkan emailnya di tab Email Terdaftar agar guru dapat masuk."
            action={
              <Button onClick={() => setTeacherModal(true)}>
                <Plus className="w-4 h-4" />
                Tambah Guru
              </Button>
            }
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-sky-50/60 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Nama Guru</th>
                  <th className="px-5 py-3">Mata Pelajaran</th>
                  <th className="px-5 py-3">Akun Firebase</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.teachers.map((t) => (
                  <tr key={t.id} className="hover:bg-sky-50/30">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{t.fullName}</p>
                      <p className="text-xs text-slate-500">{t.phone || t.email || '-'}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700">
                      {(t.subjects || []).join(' · ') || '-'}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                      {t.teacherUid ? t.teacherUid.slice(0, 12) + '…' : 'Belum terhubung'}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusText tone={t.status === 'aktif' ? 'positive' : 'neutral'}>
                        {t.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                      </StatusText>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Button variant="ghost" size="sm" onClick={() => toggleTeacherStatus(t.id, t.status)}>
                        {t.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {/* Tab Wali */}
      {tab === 'wali' &&
        (data.parents.length === 0 ? (
          <EmptyState
            showImage
            title="Belum ada data orang tua"
            description="Tambahkan profil orang tua/wali dan daftarkan emailnya di tab Email Terdaftar agar dapat memantau data anak."
            action={
              <Button onClick={() => setParentModal(true)}>
                <Plus className="w-4 h-4" />
                Tambah Orang Tua
              </Button>
            }
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-sky-50/60 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Nama Orang Tua / Wali</th>
                  <th className="px-5 py-3">Hubungan</th>
                  <th className="px-5 py-3">Akun Firebase</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.parents.map((p) => (
                  <tr key={p.id} className="hover:bg-sky-50/30">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{p.fullName}</p>
                      <p className="text-xs text-slate-500">{p.phone || p.email || '-'}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700">{p.relation || 'Orang Tua'}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                      {p.parentUid ? p.parentUid.slice(0, 12) + '…' : 'Belum terhubung'}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusText tone={p.status === 'aktif' ? 'positive' : 'neutral'}>
                        {p.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                      </StatusText>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Button variant="ghost" size="sm" onClick={() => toggleParentStatus(p.id, p.status)}>
                        {p.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {/* Tab Relasi */}
      {tab === 'relasi' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Relasi Guru ↔ Siswa
              </h2>
            </div>
            {data.teacherStudents.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">Belum ada penugasan guru ke siswa.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.teacherStudents.map((link) => (
                  <div key={link.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{link.teacherName || link.teacherId}</p>
                      <p className="text-xs text-slate-500">
                        Membimbing {link.studentName || link.studentId} · {link.subject}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeTeacherLink(link.id, link.studentId, link.teacherUid)}
                      className="text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Relasi Siswa ↔ Orang Tua
              </h2>
            </div>
            {data.studentParents.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">Belum ada relasi orang tua dan siswa.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.studentParents.map((link) => (
                  <div key={link.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{link.parentName || link.parentId}</p>
                      <p className="text-xs text-slate-500">
                        {link.relationship} dari {link.studentName || link.studentId}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeParentLink(link.id, link.studentId, link.parentUid)}
                      className="text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab Akun Aktif */}
      {tab === 'akun' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-xs">
          <table className="w-full text-left text-sm">
            <thead className="bg-sky-50/60 border-b border-slate-200 text-xs font-medium text-slate-600">
              <tr>
                <th className="px-5 py-3">Pengguna</th>
                <th className="px-5 py-3">UID</th>
                <th className="px-5 py-3">Peran RBAC</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.users.map((u) => {
                const lockedOwner = isPrimaryOwnerRow(u.email) || u.role === 'owner';
                return (
                  <tr key={u.id} className="hover:bg-sky-50/30">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{u.displayName}</p>
                      <p className="font-mono text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                      {u.uid.slice(0, 12)}…
                    </td>
                    <td className="px-5 py-3.5 text-xs font-medium text-slate-800 whitespace-nowrap">
                      {lockedOwner ? 'Owner Utama (Terkunci)' : ROLE_LABELS[u.role]}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <StatusText tone={u.status === 'aktif' ? 'positive' : 'danger'}>
                        {u.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                      </StatusText>
                    </td>
                    <td className="px-5 py-3.5">
                      {lockedOwner ? (
                        <div className="flex justify-end items-center gap-1.5 text-xs text-slate-400">
                          <Lock className="w-3.5 h-3.5" />
                          <span>Dilindungi</span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingUser(u);
                              setUForm({
                                role: u.role === 'guru' ? 'guru' : u.role === 'pending' ? 'pending' : 'orang_tua',
                                status: u.status,
                                teacherId: u.teacherId || '',
                                parentId: u.parentId || '',
                              });
                            }}
                          >
                            <Shield className="w-3.5 h-3.5" />
                            Atur Akses
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleSendPasswordReset(u.email, normalizeEmail(u.email))}
                            disabled={saving}
                            title="Kirim email reset kata sandi"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmAction({ kind: 'delete_user', user: u })}
                            className="text-rose-700 hover:bg-rose-50"
                            title="Hapus akun dan cabut akses"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: Daftarkan Email Baru */}
      <Modal
        open={registerModal}
        title="Daftarkan Email Pengguna"
        subtitle="Hanya email yang terdaftar dan aktif di sini yang dapat masuk ke RZ Bimbel."
        onClose={() => setRegisterModal(false)}
      >
        <form onSubmit={handleRegisterEmail} className="space-y-4">
          <Field label="Nama Lengkap" required>
            <input
              className={inputClass}
              value={rForm.displayName}
              onChange={(e) => setRForm({ ...rForm, displayName: e.target.value })}
              placeholder="Contoh: Ibu Siti Rahmawati / Budi Santoso"
              required
            />
          </Field>
          <Field label="Alamat Email Aktif" required hint="Gunakan email Google atau email yang aktif.">
            <input
              className={inputClass}
              type="email"
              value={rForm.email}
              onChange={(e) => setRForm({ ...rForm, email: e.target.value })}
              placeholder="nama@gmail.com"
              required
            />
          </Field>
          <Field label="Peran Pengguna" required hint="Akun Owner hanya satu dan tidak dapat ditambahkan.">
            <select
              className={inputClass}
              value={rForm.role}
              onChange={(e) =>
                setRForm({
                  ...rForm,
                  role: e.target.value as AllowedEmailRole,
                  linkedTeacherId: '',
                  linkedParentId: '',
                })
              }
            >
              <option value="guru">Guru (Siswa Binaan)</option>
              <option value="orang_tua">Orang Tua / Wali Murid</option>
            </select>
          </Field>
          {rForm.role === 'guru' && data.teachers.length > 0 && (
            <Field label="Tautkan Profil Guru (opsional)">
              <select
                className={inputClass}
                value={rForm.linkedTeacherId}
                onChange={(e) => setRForm({ ...rForm, linkedTeacherId: e.target.value })}
              >
                <option value="">-- Pilih profil guru nanti --</option>
                {data.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {rForm.role === 'orang_tua' && data.parents.length > 0 && (
            <Field label="Tautkan Profil Orang Tua (opsional)">
              <select
                className={inputClass}
                value={rForm.linkedParentId}
                onChange={(e) => setRForm({ ...rForm, linkedParentId: e.target.value })}
              >
                <option value="">-- Pilih profil orang tua nanti --</option>
                {data.parents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="No. WA / HP (opsional)">
              <input
                className={inputClass}
                value={rForm.phone}
                onChange={(e) => setRForm({ ...rForm, phone: e.target.value })}
                placeholder="0812xxxxxxxx"
              />
            </Field>
            <Field label="Catatan (opsional)">
              <input
                className={inputClass}
                value={rForm.notes}
                onChange={(e) => setRForm({ ...rForm, notes: e.target.value })}
                placeholder="Wali Nadia / Guru Matematika"
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setRegisterModal(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Mendaftarkan...' : 'Daftarkan Email'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Atur Email Terdaftar */}
      <Modal
        open={Boolean(editingEmail)}
        title="Atur Email & Hak Akses"
        subtitle={editingEmail ? editingEmail.email : ''}
        onClose={() => setEditingEmail(null)}
      >
        <form onSubmit={handleSaveEditedEmail} className="space-y-4">
          <Field label="Nama Pengguna" required>
            <input
              className={inputClass}
              value={eForm.displayName}
              onChange={(e) => setEForm({ ...eForm, displayName: e.target.value })}
              required
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Peran" required>
              <select
                className={inputClass}
                value={eForm.role}
                onChange={(e) => setEForm({ ...eForm, role: e.target.value as AllowedEmailRole })}
              >
                <option value="guru">Guru (Siswa Binaan)</option>
                <option value="orang_tua">Orang Tua / Wali Murid</option>
              </select>
            </Field>
            <Field label="Status Akses" required>
              <select
                className={inputClass}
                value={eForm.status}
                onChange={(e) => setEForm({ ...eForm, status: e.target.value as 'aktif' | 'nonaktif' })}
              >
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
              </select>
            </Field>
          </div>
          {eForm.role === 'guru' && (
            <Field label="Tautkan Profil Guru">
              <select
                className={inputClass}
                value={eForm.linkedTeacherId}
                onChange={(e) => setEForm({ ...eForm, linkedTeacherId: e.target.value })}
              >
                <option value="">-- Belum ditautkan --</option>
                {data.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {eForm.role === 'orang_tua' && (
            <Field label="Tautkan Profil Orang Tua">
              <select
                className={inputClass}
                value={eForm.linkedParentId}
                onChange={(e) => setEForm({ ...eForm, linkedParentId: e.target.value })}
              >
                <option value="">-- Belum ditautkan --</option>
                {data.parents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="No. WA / HP">
              <input
                className={inputClass}
                value={eForm.phone}
                onChange={(e) => setEForm({ ...eForm, phone: e.target.value })}
              />
            </Field>
            <Field label="Catatan">
              <input
                className={inputClass}
                value={eForm.notes}
                onChange={(e) => setEForm({ ...eForm, notes: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setEditingEmail(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Konfirmasi Reset / Hapus */}
      <Modal
        open={Boolean(confirmAction)}
        title={
          confirmAction?.kind === 'reset_access'
            ? 'Reset Akses Pengguna'
            : 'Hapus Akses Pengguna'
        }
        onClose={() => setConfirmAction(null)}
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 leading-relaxed">
            {confirmAction?.kind === 'reset_access' && (
              <>
                Tautan akun dan sesi aktif milik{' '}
                <span className="font-mono font-medium text-slate-900">
                  {confirmAction.entry.email}
                </span>{' '}
                akan dilepas. Saat login berikutnya, pengguna wajib memverifikasi ulang dan data
                perannya akan disinkronkan kembali dari daftar Owner.
              </>
            )}
            {confirmAction?.kind === 'delete_email' && (
              <>
                Email{' '}
                <span className="font-mono font-medium text-slate-900">
                  {confirmAction.entry.email}
                </span>{' '}
                akan dihapus dari daftar akses dan akun pengguna tersebut langsung kehilangan izin
                masuk ke RZ Bimbel.
              </>
            )}
            {confirmAction?.kind === 'delete_user' && (
              <>
                Akun{' '}
                <span className="font-mono font-medium text-slate-900">
                  {confirmAction.user.email}
                </span>{' '}
                beserta izin masuknya pada daftar email akan dihapus dari RZ Bimbel.
              </>
            )}
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setConfirmAction(null)}>
              Batal
            </Button>
            <Button
              variant={confirmAction?.kind === 'reset_access' ? 'primary' : 'danger'}
              disabled={saving}
              onClick={executeConfirmAction}
            >
              {saving
                ? 'Memproses...'
                : confirmAction?.kind === 'reset_access'
                  ? 'Ya, Reset Akses'
                  : 'Ya, Hapus Akses'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modals: Teacher / Parent / Links */}
      <Modal open={teacherModal} title="Tambah Profil Guru" onClose={() => setTeacherModal(false)}>
        <form onSubmit={saveTeacher} className="space-y-4">
          <Field label="Nama Lengkap & Gelar" required>
            <input className={inputClass} value={tForm.fullName} onChange={(e) => setTForm({ ...tForm, fullName: e.target.value })} required />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Email">
              <input className={inputClass} type="email" value={tForm.email} onChange={(e) => setTForm({ ...tForm, email: e.target.value })} />
            </Field>
            <Field label="No. HP / WA">
              <input className={inputClass} value={tForm.phone} onChange={(e) => setTForm({ ...tForm, phone: e.target.value })} />
            </Field>
          </div>
          <Field label="Pendidikan Terakhir">
            <input className={inputClass} value={tForm.education} onChange={(e) => setTForm({ ...tForm, education: e.target.value })} placeholder="Contoh: S1 Pendidikan Matematika" />
          </Field>
          <Field label="Mata Pelajaran Utama">
            <select
              className={inputClass}
              value={tForm.subjects[0] || 'Matematika'}
              onChange={(e) => setTForm({ ...tForm, subjects: [e.target.value] })}
            >
              {SUBJECT_OPTIONS.map((subj) => (
                <option key={subj} value={subj}>{subj}</option>
              ))}
            </select>
          </Field>
          <Field label="UID Firebase Guru (opsional)" hint="Dapat ditautkan otomatis melalui tab Email Terdaftar.">
            <input className={`${inputClass} font-mono`} value={tForm.teacherUid} onChange={(e) => setTForm({ ...tForm, teacherUid: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setTeacherModal(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Guru'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={parentModal} title="Tambah Profil Orang Tua / Wali" onClose={() => setParentModal(false)}>
        <form onSubmit={saveParent} className="space-y-4">
          <Field label="Nama Lengkap" required>
            <input className={inputClass} value={pForm.fullName} onChange={(e) => setPForm({ ...pForm, fullName: e.target.value })} required />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Email">
              <input className={inputClass} type="email" value={pForm.email} onChange={(e) => setPForm({ ...pForm, email: e.target.value })} />
            </Field>
            <Field label="No. HP / WA">
              <input className={inputClass} value={pForm.phone} onChange={(e) => setPForm({ ...pForm, phone: e.target.value })} />
            </Field>
          </div>
          <Field label="Hubungan Keluarga">
            <select className={inputClass} value={pForm.relation} onChange={(e) => setPForm({ ...pForm, relation: e.target.value })}>
              <option value="Ibu">Ibu</option>
              <option value="Ayah">Ayah</option>
              <option value="Wali">Wali</option>
            </select>
          </Field>
          <Field label="Alamat">
            <input className={inputClass} value={pForm.address} onChange={(e) => setPForm({ ...pForm, address: e.target.value })} />
          </Field>
          <Field label="UID Firebase Orang Tua (opsional)">
            <input className={`${inputClass} font-mono`} value={pForm.parentUid} onChange={(e) => setPForm({ ...pForm, parentUid: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setParentModal(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Orang Tua'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={linkTeacherModal} title="Tugaskan Guru ke Siswa" onClose={() => setLinkTeacherModal(false)}>
        <form onSubmit={saveTeacherLink} className="space-y-4">
          <Field label="Pilih Guru" required>
            <select className={inputClass} value={ltForm.teacherId} onChange={(e) => setLtForm({ ...ltForm, teacherId: e.target.value })} required>
              <option value="">-- Pilih guru --</option>
              {data.teachers.filter((t) => t.status === 'aktif').map((t) => (
                <option key={t.id} value={t.id}>{t.fullName}</option>
              ))}
            </select>
          </Field>
          <Field label="Pilih Siswa" required>
            <select className={inputClass} value={ltForm.studentId} onChange={(e) => setLtForm({ ...ltForm, studentId: e.target.value })} required>
              <option value="">-- Pilih siswa --</option>
              {data.students.filter((s) => s.status === 'aktif').map((s) => (
                <option key={s.id} value={s.id}>{s.fullName} ({s.grade})</option>
              ))}
            </select>
          </Field>
          <Field label="Mata Pelajaran" required>
            <select className={inputClass} value={ltForm.subject} onChange={(e) => setLtForm({ ...ltForm, subject: e.target.value })}>
              {SUBJECT_OPTIONS.map((subj) => (
                <option key={subj} value={subj}>{subj}</option>
              ))}
            </select>
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setLinkTeacherModal(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Penugasan'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={linkParentModal} title="Hubungkan Orang Tua ke Siswa" onClose={() => setLinkParentModal(false)}>
        <form onSubmit={saveParentLink} className="space-y-4">
          <Field label="Pilih Orang Tua / Wali" required>
            <select className={inputClass} value={lpForm.parentId} onChange={(e) => setLpForm({ ...lpForm, parentId: e.target.value })} required>
              <option value="">-- Pilih orang tua --</option>
              {data.parents.filter((p) => p.status === 'aktif').map((p) => (
                <option key={p.id} value={p.id}>{p.fullName} ({p.relation || 'Wali'})</option>
              ))}
            </select>
          </Field>
          <Field label="Pilih Siswa" required>
            <select className={inputClass} value={lpForm.studentId} onChange={(e) => setLpForm({ ...lpForm, studentId: e.target.value })} required>
              <option value="">-- Pilih siswa --</option>
              {data.students.filter((s) => s.status === 'aktif').map((s) => (
                <option key={s.id} value={s.id}>{s.fullName} ({s.grade})</option>
              ))}
            </select>
          </Field>
          <Field label="Hubungan">
            <input className={inputClass} value={lpForm.relationship} onChange={(e) => setLpForm({ ...lpForm, relationship: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setLinkParentModal(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Relasi'}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editingUser)}
        title="Atur Peran & Hak Akses"
        subtitle={editingUser ? `${editingUser.displayName} · ${editingUser.email}` : ''}
        onClose={() => setEditingUser(null)}
      >
        <form onSubmit={saveUserRole} className="space-y-4">
          <Field label="Peran (RBAC)" required hint="Peran Owner hanya dimiliki oleh akun Owner utama.">
            <select
              className={inputClass}
              value={uForm.role}
              onChange={(e) => setUForm({ ...uForm, role: e.target.value as Exclude<UserRole, 'owner'> })}
            >
              <option value="guru">Guru (Siswa Binaan)</option>
              <option value="orang_tua">Orang Tua (Anak Terhubung)</option>
              <option value="pending">Pending (Menunggu)</option>
            </select>
          </Field>
          <Field label="Status Akun" required>
            <select
              className={inputClass}
              value={uForm.status}
              onChange={(e) => setUForm({ ...uForm, status: e.target.value as 'aktif' | 'nonaktif' })}
            >
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </Field>
          {uForm.role === 'guru' && (
            <Field label="Tautkan ke Profil Guru">
              <select
                className={inputClass}
                value={uForm.teacherId}
                onChange={(e) => setUForm({ ...uForm, teacherId: e.target.value })}
              >
                <option value="">-- Pilih profil guru --</option>
                {data.teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.fullName}</option>
                ))}
              </select>
            </Field>
          )}
          {uForm.role === 'orang_tua' && (
            <Field label="Tautkan ke Profil Orang Tua">
              <select
                className={inputClass}
                value={uForm.parentId}
                onChange={(e) => setUForm({ ...uForm, parentId: e.target.value })}
              >
                <option value="">-- Pilih profil orang tua --</option>
                {data.parents.map((p) => (
                  <option key={p.id} value={p.id}>{p.fullName}</option>
                ))}
              </select>
            </Field>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setEditingUser(null)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Hak Akses'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
