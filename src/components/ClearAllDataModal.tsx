import React, { useState } from 'react';
import { AlertTriangle, Download, Loader2, Trash2 } from 'lucide-react';
import { formatReadableError } from '../lib/firebase';
import { downloadJson, todayIso } from '../lib/format';
import { clearAllBimbelData, exportFullBackup } from '../lib/services';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { Button, inputClass, Modal } from './ui/Primitives';

export function ClearAllDataModal({
  open,
  onClose,
  totalOperationalCount,
}: {
  open: boolean;
  onClose: () => void;
  totalOperationalCount: number;
}) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [confirmText, setConfirmText] = useState('');
  const [deleteOtherUsers, setDeleteOtherUsers] = useState(false);
  const [clearLocalSettings, setClearLocalSettings] = useState(true);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<{ col: string; deleted: number } | null>(null);

  const canConfirm = confirmText.trim().toUpperCase() === 'HAPUS';

  const handleResetStateAndClose = () => {
    if (busy) return;
    setConfirmText('');
    setDeleteOtherUsers(false);
    setClearLocalSettings(true);
    setProgress(null);
    onClose();
  };

  const handleBackupFirst = async () => {
    setDownloading(true);
    try {
      const payload = await exportFullBackup();
      downloadJson(`rz-bimbel-backup-sebelum-hapus-${todayIso()}.json`, payload);
      showToast('Cadangan JSON berhasil diunduh sebelum penghapusan.');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setDownloading(false);
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !canConfirm) return;
    setBusy(true);
    setProgress({ col: 'students', deleted: 0 });

    try {
      const result = await clearAllBimbelData(
        {
          uid: profile.uid,
          displayName: profile.displayName,
          role: profile.role,
        },
        {
          deleteOtherUsers,
          clearLocalSettings,
          onProgress: (col, deleted) => setProgress({ col, deleted }),
        }
      );

      showToast(
        result.totalDeleted > 0
          ? `Semua data berhasil dihapus (${result.totalDeleted} dokumen dari Cloud Firestore).`
          : 'Database Cloud Firestore sudah kosong.'
      );
      setConfirmText('');
      setProgress(null);
      onClose();
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Hapus Semua Data RZ Bimbel"
      subtitle="Menghapus permanen seluruh dokumen operasional di Cloud Firestore."
      onClose={handleResetStateAndClose}
    >
      <form onSubmit={handleConfirmDelete} className="space-y-5">
        <div className="flex items-start gap-3 p-4 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-900 leading-relaxed">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-sm">Tindakan ini tidak dapat dibatalkan</p>
            <p>
              Seluruh data pada 15 koleksi operasional (siswa, wali, guru, relasi, paket,
              pendaftaran, absensi, jadwal, laporan evaluasi, materi, tagihan, bukti pembayaran,
              notifikasi, dan audit log — saat ini sekitar{' '}
              <span className="font-mono font-semibold">{totalOperationalCount}</span> dokumen
              termuat) serta penanda data awal akan dihapus permanen.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
          <span className="text-slate-600">
            Ingin menyimpan arsip dulu sebelum membersihkan database?
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={downloading || busy}
            onClick={handleBackupFirst}
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Mengunduh...' : 'Unduh Cadangan'}
          </Button>
        </div>

        <div className="space-y-3 text-xs text-slate-700">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={deleteOtherUsers}
              onChange={(e) => setDeleteOtherUsers(e.target.checked)}
              disabled={busy}
              className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            <span>
              <strong className="text-slate-900">Hapus juga akun pengguna lain</strong> (Guru /
              Wali Murid / Pending). Akun Owner Anda ({profile?.email}) tetap aman dan tidak
              dihapus.
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={clearLocalSettings}
              onChange={(e) => setClearLocalSettings(e.target.checked)}
              disabled={busy}
              className="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            <span>
              Reset juga pengaturan template WhatsApp & info rekening invoice di perangkat ini.
            </span>
          </label>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-700">
            Ketik <span className="font-mono font-bold text-rose-700">HAPUS</span> untuk konfirmasi
          </label>
          <input
            type="text"
            className={`${inputClass} font-mono uppercase`}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="HAPUS"
            disabled={busy}
            autoComplete="off"
          />
        </div>

        {progress && (
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
            <Loader2 className="w-4 h-4 animate-spin text-sky-600 shrink-0" />
            <span>
              Menghapus koleksi <code className="font-mono font-semibold">{progress.col}</code> ·{' '}
              <span className="font-mono tabular-nums">{progress.deleted}</span> dokumen dihapus...
            </span>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={handleResetStateAndClose}
          >
            Batal
          </Button>
          <Button type="submit" variant="danger" disabled={!canConfirm || busy}>
            <Trash2 className="w-4 h-4" />
            {busy ? 'Menghapus...' : 'Hapus Semua Data'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
