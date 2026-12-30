import React, { useState } from 'react';
import { Download, ExternalLink, RotateCcw, Trash2, Upload } from 'lucide-react';
import { firebaseConfig, firebaseConsoleLinks, formatReadableError } from '../lib/firebase';
import { downloadJson, formatDateTime, todayIso } from '../lib/format';
import { exportFullBackup, restoreBackupJson } from '../lib/services';
import { useAuth } from '../components/AuthContext';
import { ClearAllDataModal } from '../components/ClearAllDataModal';
import { useToast } from '../components/ToastContext';
import {
  Button,
  EmptyState,
  PageHeader,
  SegmentedTabs,
  StatusText,
} from '../components/ui/Primitives';
import type { BimbelDataState } from '../hooks/useBimbelData';
import { ROLE_LABELS } from '../types/models';

export function AdminToolsPage({ data }: { data: BimbelDataState }) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'audit' | 'cadangan' | 'konfigurasi'>('cadangan');
  const [busy, setBusy] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);

  const handleExportBackup = async () => {
    setBusy(true);
    try {
      const payload = await exportFullBackup();
      downloadJson(`rz-bimbel-backup-${todayIso()}.json`, payload);
      showToast('Cadangan database JSON berhasil diunduh.');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const count = await restoreBackupJson(
        { uid: profile.uid, displayName: profile.displayName, role: profile.role },
        parsed
      );
      showToast(`Berhasil memulihkan ${count} dokumen ke Cloud Firestore.`);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const collectionStats = [
    { name: 'allowed_emails', count: data.allowedEmails.length },
    { name: 'users', count: data.users.length },
    { name: 'students', count: data.students.length },
    { name: 'parents', count: data.parents.length },
    { name: 'teachers', count: data.teachers.length },
    { name: 'student_parents', count: data.studentParents.length },
    { name: 'teacher_students', count: data.teacherStudents.length },
    { name: 'packages', count: data.packages.length },
    { name: 'enrollments', count: data.enrollments.length },
    { name: 'attendance', count: data.attendance.length },
    { name: 'schedules', count: data.schedules.length },
    { name: 'learning_reports', count: data.reports.length },
    { name: 'learning_materials', count: data.materials.length },
    { name: 'invoices', count: data.invoices.length },
    { name: 'payments', count: data.payments.length },
    { name: 'notifications', count: data.notifications.length },
    { name: 'audit_logs', count: data.auditLogs.length },
  ];

  const totalOperationalCount = collectionStats
    .filter((c) => c.name !== 'users' && c.name !== 'allowed_emails')
    .reduce((acc, c) => acc + c.count, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit, Cadangan & Konfigurasi"
        description="Kelola cadangan JSON, hapus semua data operasional, pantau log aktivitas, dan tinjau konfigurasi Firebase."
        actions={
          <Button variant="danger" onClick={() => setClearModalOpen(true)}>
            <Trash2 className="w-4 h-4" />
            Hapus Semua Data
          </Button>
        }
      />

      <SegmentedTabs
        active={tab}
        onChange={setTab}
        items={[
          { id: 'cadangan', label: 'Cadangan & Reset Data', count: totalOperationalCount },
          { id: 'audit', label: 'Audit Log', count: data.auditLogs.length },
          { id: 'konfigurasi', label: 'Konfigurasi Firebase' },
        ]}
      />

      {tab === 'audit' &&
        (data.auditLogs.length === 0 ? (
          <EmptyState
            showImage
            title="Belum ada log aktivitas"
            description="Setiap penambahan siswa, pencatatan absensi, pembuatan tagihan, konfirmasi pembayaran, dan perubahan hak akses tercatat otomatis di sini."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-sky-50/60 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Waktu</th>
                  <th className="px-5 py-3">Pengguna</th>
                  <th className="px-5 py-3">Aksi</th>
                  <th className="px-5 py-3">Ringkasan Aktivitas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-sky-50/30">
                    <td className="px-5 py-3 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-5 py-3">
                      <p className="text-xs font-medium text-slate-900">{log.actorName}</p>
                      <p className="text-[11px] text-slate-500">{ROLE_LABELS[log.actorRole]}</p>
                    </td>
                    <td className="px-5 py-3 text-xs font-mono text-slate-700 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700 leading-relaxed">
                      {log.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === 'cadangan' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xs flex flex-col justify-between">
              <div className="space-y-2">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Unduh Cadangan (JSON)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Ekspor seluruh koleksi operasional RZ Bimbel dari Cloud Firestore ke satu file
                  JSON sebagai arsip aman.
                </p>
              </div>
              <div>
                <Button onClick={handleExportBackup} disabled={busy}>
                  <Download className="w-4 h-4" />
                  {busy ? 'Menyiapkan...' : 'Unduh Cadangan'}
                </Button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xs flex flex-col justify-between">
              <div className="space-y-2">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Pulihkan dari JSON
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Unggah file cadangan <code className="font-mono">.json</code> untuk memulihkan
                  data ke Firestore.
                </p>
              </div>
              <div>
                <label className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-xl hover:bg-sky-50/50 hover:border-sky-200 cursor-pointer min-h-[40px]">
                  {busy ? <RotateCcw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {busy ? 'Memulihkan...' : 'Pilih File JSON'}
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    disabled={busy}
                    onChange={handleRestoreFile}
                  />
                </label>
              </div>
            </div>

            <div className="bg-rose-50/60 border border-rose-200 rounded-2xl p-6 space-y-4 flex flex-col justify-between">
              <div className="space-y-2">
                <h2 className="font-display text-base font-semibold text-rose-900">
                  Hapus Semua Data
                </h2>
                <p className="text-xs text-rose-800/90 leading-relaxed">
                  Kosongkan seluruh 15 koleksi operasional Cloud Firestore agar RZ Bimbel mulai
                  bersih dari nol. Akun Owner Anda tetap aman.
                </p>
              </div>
              <div>
                <Button variant="danger" onClick={() => setClearModalOpen(true)} disabled={busy}>
                  <Trash2 className="w-4 h-4" />
                  Hapus Semua Data
                </Button>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
            <h3 className="font-display text-sm font-semibold text-slate-900 mb-4">
              Ringkasan 17 Koleksi Cloud Firestore
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {collectionStats.map((item) => (
                <div
                  key={item.name}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-100 bg-sky-50/40 flex items-center justify-between gap-2"
                >
                  <span className="font-mono text-[11px] text-slate-700 truncate">{item.name}</span>
                  <span
                    className={`font-mono tabular-nums text-xs font-semibold ${
                      item.count === 0 ? 'text-slate-400' : 'text-sky-700'
                    }`}
                  >
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ClearAllDataModal
        open={clearModalOpen}
        onClose={() => setClearModalOpen(false)}
        totalOperationalCount={totalOperationalCount}
      />

      {tab === 'konfigurasi' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            <div className="px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Proyek Firebase Aktif</p>
                <p className="font-mono text-xs text-slate-500 mt-0.5">{firebaseConfig.projectId}</p>
              </div>
              <StatusText tone="positive">Terhubung</StatusText>
            </div>
            <div className="px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Cloud Firestore Database ID</p>
                <p className="font-mono text-xs text-slate-500 mt-0.5">
                  {firebaseConfig.firestoreDatabaseId}
                </p>
              </div>
              <StatusText tone="positive">Aturan Keamanan Aktif</StatusText>
            </div>
            <div className="px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Firebase Authentication</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Google Sign-In aktif. Metode Email/Password dapat diaktifkan di Console bila diperlukan.
                </p>
              </div>
              <a
                href={firebaseConsoleLinks.auth}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1 shrink-0"
              >
                Console <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
            <div className="px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Firebase Storage</p>
                <p className="font-mono text-xs text-slate-500 mt-0.5">
                  {firebaseConfig.storageBucket || 'Belum dikonfigurasi'}
                </p>
              </div>
              <a
                href={firebaseConsoleLinks.storage}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1 shrink-0"
              >
                Aktifkan / Rules <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
            <div className="px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">Firebase Cloud Messaging (FCM)</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Notifikasi dalam aplikasi aktif real-time via Firestore. Untuk push browser latar belakang,
                  tambahkan <code className="font-mono">VITE_FIREBASE_VAPID_KEY</code> dari Console.
                </p>
              </div>
              <a
                href={firebaseConsoleLinks.messaging}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-teal-700 hover:underline inline-flex items-center gap-1 shrink-0"
              >
                Pengaturan FCM <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          <div className="p-5 rounded-xl border border-slate-200 bg-white text-xs text-slate-600 leading-relaxed space-y-1.5">
            <p className="font-semibold text-slate-900">Catatan Keamanan</p>
            <p>
              Seluruh aturan akses 16 koleksi disimpan pada file <code className="font-mono">firestore.rules</code> dan
              template aturan file pada <code className="font-mono">storage.rules</code>. Disarankan untuk meninjau
              ulang aturan sebelum digunakan pada data siswa skala produksi.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
