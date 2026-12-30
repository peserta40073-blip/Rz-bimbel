import React, { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  MessageCircle,
  Plus,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import {
  loadBillingSettings,
  saveBillingSettings,
  type BillingTemplateSettings,
} from '../lib/billingSettings';
import {
  createSafeId,
  db,
  firebaseConsoleLinks,
  formatReadableError,
  uploadFileToStorage,
} from '../lib/firebase';
import {
  addDaysIso,
  buildWhatsAppUrl,
  clip,
  exportToCsv,
  formatDate,
  formatRupiah,
  makeInvoiceNumber,
} from '../lib/format';
import { confirmOrRejectPayment, submitPaymentProof, writeAuditLog } from '../lib/services';
import { useAuth } from '../components/AuthContext';
import {
  buildPaymentProofWaMessage,
  InvoiceDocumentModal,
} from '../components/InvoiceDocumentModal';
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
  INVOICE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_RECORD_LABELS,
  type InvoiceRecord,
  type PaymentMethod,
  type PaymentRecord,
} from '../types/models';

export function BillingPage({
  data,
  initialInvoiceId,
  onClearInvoiceId,
}: {
  data: BimbelDataState;
  initialInvoiceId?: string | null;
  onClearInvoiceId?: () => void;
}) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const isOwner = profile?.role === 'owner';

  const [tab, setTab] = useState<'tagihan' | 'pembayaran'>('tagihan');
  const [invModal, setInvModal] = useState(false);
  const [payInvoice, setPayInvoice] = useState<InvoiceRecord | null>(null);
  const [activeDocInvoice, setActiveDocInvoice] = useState<InvoiceRecord | null>(null);
  const [deepLinkNotice, setDeepLinkNotice] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);

  // Post-upload confirmation state for sending proof via WhatsApp
  const [submittedProofWa, setSubmittedProofWa] = useState<{
    invoice: InvoiceRecord;
    waMessage: string;
    waUrl: string;
    hasProofUrl: boolean;
  } | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);

  // Billing template settings (Admin WA, bank info, business name) stored in localStorage
  const [settings, setSettings] = useState<BillingTemplateSettings>(() => loadBillingSettings());
  const [settingsModal, setSettingsModal] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<BillingTemplateSettings>(settings);

  const [invForm, setInvForm] = useState({
    enrollmentId: '',
    amount: 320000,
    dueDate: addDaysIso(7),
    notes: '',
  });

  const [payForm, setPayForm] = useState({
    method: 'transfer_bank' as PaymentMethod,
    referenceNote: '',
  });

  const actor = profile
    ? { uid: profile.uid, displayName: profile.displayName, role: profile.role }
    : null;

  // Handle direct invoice link (#/tagihan/<invoiceId>)
  useEffect(() => {
    if (!initialInvoiceId) {
      setDeepLinkNotice(null);
      return;
    }

    const fromLive = data.invoices.find((i) => i.id === initialInvoiceId);
    if (fromLive) {
      setActiveDocInvoice(fromLive);
      setDeepLinkNotice(null);
      return;
    }

    if (data.loading) return;

    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'invoices', initialInvoiceId));
        if (cancelled) return;
        if (!snap.exists()) {
          setDeepLinkNotice(
            `Invoice dengan ID "${initialInvoiceId}" tidak ditemukan atau telah dihapus.`
          );
          return;
        }
        setActiveDocInvoice({ id: snap.id, ...(snap.data() as Omit<InvoiceRecord, 'id'>) });
        setDeepLinkNotice(null);
      } catch {
        if (cancelled) return;
        setDeepLinkNotice(
          `Anda tidak memiliki izin untuk membuka invoice "${initialInvoiceId}". Pastikan masuk dengan akun Wali Murid yang terhubung dengan siswa tersebut.`
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialInvoiceId, data.invoices, data.loading]);

  const handleCloseDocModal = () => {
    setActiveDocInvoice(null);
    if (initialInvoiceId && onClearInvoiceId) {
      onClearInvoiceId();
    }
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: BillingTemplateSettings = {
      businessName: settingsDraft.businessName.trim() || 'RZ Bimbel',
      businessAddress: settingsDraft.businessAddress.trim(),
      adminWa: settingsDraft.adminWa.trim(),
      bankInfo: settingsDraft.bankInfo.trim(),
      footerNote: settingsDraft.footerNote.trim(),
    };
    saveBillingSettings(cleaned);
    setSettings(cleaned);
    setSettingsModal(false);
    showToast('Pengaturan WA & rekening invoice berhasil disimpan.');
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const enr = data.enrollments.find((item) => item.id === invForm.enrollmentId);
    if (!enr) {
      showToast('Pilih pendaftaran paket siswa terlebih dahulu.', 'error');
      return;
    }
    setSaving(true);
    const id = createSafeId('inv');
    const invoiceNumber = makeInvoiceNumber();
    try {
      await setDoc(doc(db, 'invoices', id), {
        invoiceNumber,
        enrollmentId: enr.id,
        studentId: enr.studentId,
        studentName: clip(enr.studentName, 120),
        packageName: clip(enr.packageName, 120),
        amount: Math.max(0, Number(invForm.amount) || 0),
        dueDate: invForm.dueDate,
        status: 'belum_bayar',
        notes: clip(invForm.notes, 500),
        parentUids: (enr.parentUids || []).slice(0, 5),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAuditLog(
        actor,
        'BUAT_TAGIHAN',
        'invoices',
        `Menerbitkan tagihan ${invoiceNumber} untuk ${enr.studentName} (${formatRupiah(invForm.amount)}).`,
        id
      );
      showToast(`Tagihan ${invoiceNumber} berhasil dibuat.`);
      setInvModal(false);
      // Offer immediate view/WA send
      setActiveDocInvoice({
        id,
        invoiceNumber,
        enrollmentId: enr.id,
        studentId: enr.studentId,
        studentName: clip(enr.studentName, 120),
        packageName: clip(enr.packageName, 120),
        amount: Math.max(0, Number(invForm.amount) || 0),
        dueDate: invForm.dueDate,
        status: 'belum_bayar',
        notes: clip(invForm.notes, 500),
        parentUids: (enr.parentUids || []).slice(0, 5),
      });
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !payInvoice) return;
    setSaving(true);
    setStorageWarning(null);
    try {
      let proofUrl = '';
      let storagePath = '';
      let proofFileName = '';

      if (proofFile) {
        try {
          const uploaded = await uploadFileToStorage('payments', payInvoice.id, proofFile);
          proofUrl = uploaded.url;
          storagePath = uploaded.path;
          proofFileName = uploaded.fileName;
        } catch (err) {
          setStorageWarning(
            `Bukti file belum dapat diunggah ke Firebase Storage (${formatReadableError(err)}). Aktifkan Storage di Firebase Console, atau isi catatan nomor referensi transfer.`
          );
          if (!payForm.referenceNote.trim()) {
            setSaving(false);
            return;
          }
        }
      }

      const paymentId = await submitPaymentProof(actor, {
        invoice: payInvoice,
        method: payForm.method,
        amount: payInvoice.amount,
        proofUrl: proofUrl || undefined,
        storagePath: storagePath || undefined,
        proofFileName: proofFileName || undefined,
        referenceNote: payForm.referenceNote,
      });

      const syntheticPayment: PaymentRecord = {
        id: paymentId,
        invoiceId: payInvoice.id,
        invoiceNumber: payInvoice.invoiceNumber,
        enrollmentId: payInvoice.enrollmentId,
        studentId: payInvoice.studentId,
        studentName: payInvoice.studentName,
        amount: payInvoice.amount,
        method: payForm.method,
        proofUrl: proofUrl || undefined,
        storagePath: storagePath || undefined,
        proofFileName: proofFileName || undefined,
        referenceNote: payForm.referenceNote || undefined,
        submittedByUid: actor.uid,
        submittedByName: actor.displayName,
        status: 'menunggu_konfirmasi',
        parentUids: payInvoice.parentUids || [],
      };

      const waMessage = buildPaymentProofWaMessage({
        invoice: payInvoice,
        payment: syntheticPayment,
        senderName: actor.displayName,
        settings,
      });

      setSubmittedProofWa({
        invoice: payInvoice,
        waMessage,
        waUrl: buildWhatsAppUrl(settings.adminWa, waMessage),
        hasProofUrl: Boolean(proofUrl),
      });
      setCopiedWa(false);
      showToast('Bukti pembayaran terkirim. Menunggu konfirmasi Owner.');
      setProofFile(null);
      setPayForm({ method: 'transfer_bank', referenceNote: '' });
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleClosePayModal = () => {
    setPayInvoice(null);
    setSubmittedProofWa(null);
    setStorageWarning(null);
    setProofFile(null);
  };

  const handleCopySubmittedWa = async () => {
    if (!submittedProofWa) return;
    try {
      await navigator.clipboard.writeText(submittedProofWa.waMessage);
      setCopiedWa(true);
      window.setTimeout(() => setCopiedWa(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleConfirm = async (pay: PaymentRecord) => {
    if (!actor) return;
    setSaving(true);
    try {
      await confirmOrRejectPayment(actor, pay, 'dikonfirmasi');
      showToast(`Pembayaran ${pay.invoiceNumber || ''} dikonfirmasi & tagihan menjadi LUNAS.`);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !rejectTarget) return;
    setSaving(true);
    try {
      await confirmOrRejectPayment(actor, rejectTarget, 'ditolak', rejectReason);
      showToast(`Pembayaran ditolak & status tagihan dikembalikan ke Belum Bayar.`, 'info');
      setRejectTarget(null);
      setRejectReason('');
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportInvoicesCsv = () => {
    exportToCsv(
      'tagihan-rz-bimbel.csv',
      ['Nomor Tagihan', 'Siswa', 'Paket', 'Nominal', 'Jatuh Tempo', 'Status'],
      data.invoices.map((i) => [
        i.invoiceNumber,
        i.studentName,
        i.packageName,
        i.amount,
        i.dueDate,
        INVOICE_STATUS_LABELS[i.status],
      ])
    );
  };

  const findInvoiceForPayment = (pay: PaymentRecord): InvoiceRecord | null => {
    return data.invoices.find((inv) => inv.id === pay.invoiceId) || null;
  };

  const totalLunas = data.invoices
    .filter((i) => i.status === 'lunas')
    .reduce((acc, i) => acc + i.amount, 0);
  const totalPiutang = data.invoices
    .filter((i) => i.status === 'belum_bayar' || i.status === 'menunggu_konfirmasi')
    .reduce((acc, i) => acc + i.amount, 0);

  const liveActiveDocInvoice = activeDocInvoice
    ? data.invoices.find((i) => i.id === activeDocInvoice.id) || activeDocInvoice
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tagihan & Pembayaran"
        description="Terbitkan invoice, kirim tagihan atau kwitansi ke WhatsApp wali murid, dan konfirmasi bukti pembayaran secara real-time."
        actions={
          <>
            {isOwner && (
              <Button
                variant="secondary"
                onClick={() => {
                  setSettingsDraft(settings);
                  setSettingsModal(true);
                }}
              >
                <Settings className="w-4 h-4" />
                Pengaturan WA & Rekening
              </Button>
            )}
            {data.invoices.length > 0 && (
              <Button variant="secondary" onClick={exportInvoicesCsv}>
                <Download className="w-4 h-4" />
                Ekspor CSV
              </Button>
            )}
            {isOwner && (
              <Button onClick={() => setInvModal(true)}>
                <Plus className="w-4 h-4" />
                Buat Tagihan
              </Button>
            )}
          </>
        }
      />

      {deepLinkNotice && (
        <div className="flex items-start justify-between gap-3 p-4 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900">
          <p className="leading-relaxed">{deepLinkNotice}</p>
          <button
            type="button"
            onClick={() => {
              setDeepLinkNotice(null);
              if (onClearInvoiceId) onClearInvoiceId();
            }}
            className="text-amber-800 hover:text-amber-950 font-medium shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Owner WA/Bank quick info strip */}
      {isOwner && (!settings.adminWa || !settings.bankInfo) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-slate-200 bg-white text-xs text-slate-600">
          <p>
            Lengkapi <span className="font-medium text-slate-900">Nomor WA Admin</span> dan{' '}
            <span className="font-medium text-slate-900">Info Rekening</span> agar otomatis
            muncul pada dokumen invoice dan pesan WhatsApp.
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSettingsDraft(settings);
              setSettingsModal(true);
            }}
          >
            Atur Sekarang
          </Button>
        </div>
      )}

      {/* Financial Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Total Lunas</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-emerald-700 mt-1.5">
            {formatRupiah(totalLunas)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Belum Terbayar / Proses</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1.5">
            {formatRupiah(totalPiutang)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Menunggu Konfirmasi</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-amber-700 mt-1.5">
            {data.payments.filter((p) => p.status === 'menunggu_konfirmasi').length} transaksi
          </p>
        </div>
      </div>

      <SegmentedTabs
        active={tab}
        onChange={setTab}
        items={[
          { id: 'tagihan', label: 'Daftar Tagihan', count: data.invoices.length },
          { id: 'pembayaran', label: 'Bukti Pembayaran', count: data.payments.length },
        ]}
      />

      {/* Tab Tagihan */}
      {tab === 'tagihan' &&
        (data.invoices.length === 0 ? (
          <EmptyState
            title="Belum ada tagihan"
            description="Tagihan akan otomatis muncul saat siswa didaftarkan ke paket les atau dibuat langsung oleh Owner."
            action={
              isOwner ? (
                <Button onClick={() => setInvModal(true)}>
                  <Plus className="w-4 h-4" />
                  Buat Tagihan Pertama
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">No. Tagihan</th>
                  <th className="px-5 py-3">Siswa & Paket</th>
                  <th className="px-5 py-3">Jatuh Tempo</th>
                  <th className="px-5 py-3 text-right">Nominal</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setActiveDocInvoice(inv)}
                        className="hover:text-teal-700 hover:underline cursor-pointer"
                      >
                        {inv.invoiceNumber}
                      </button>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{inv.studentName}</p>
                      <p className="text-xs text-slate-500">{inv.packageName}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDate(inv.dueDate)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {formatRupiah(inv.amount)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusText
                        tone={
                          inv.status === 'lunas'
                            ? 'positive'
                            : inv.status === 'menunggu_konfirmasi'
                              ? 'warning'
                              : inv.status === 'dibatalkan'
                                ? 'neutral'
                                : 'danger'
                        }
                      >
                        {INVOICE_STATUS_LABELS[inv.status]}
                      </StatusText>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setActiveDocInvoice(inv)}
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-700" />
                          {inv.status === 'lunas' ? 'Kwitansi WA' : 'Invoice / WA'}
                        </Button>
                        {inv.status === 'belum_bayar' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSubmittedProofWa(null);
                              setStorageWarning(null);
                              setProofFile(null);
                              setPayInvoice(inv);
                            }}
                          >
                            <Upload className="w-3.5 h-3.5" />
                            Unggah Bukti
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {/* Tab Pembayaran */}
      {tab === 'pembayaran' &&
        (data.payments.length === 0 ? (
          <EmptyState
            title="Belum ada bukti pembayaran masuk"
            description="Saat Orang Tua mengunggah bukti transfer pada tagihan aktif, datanya langsung tampil di sini untuk dikonfirmasi Owner."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Siswa & Tagihan</th>
                  <th className="px-5 py-3">Metode</th>
                  <th className="px-5 py-3 text-right">Nominal</th>
                  <th className="px-5 py-3">Bukti</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.payments.map((pay) => {
                  const linkedInvoice = findInvoiceForPayment(pay);
                  return (
                    <tr key={pay.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-900">{pay.studentName}</p>
                        <p className="text-xs text-slate-500">
                          {pay.invoiceNumber || '-'} · Oleh {pay.submittedByName}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-700">
                        {PAYMENT_METHOD_LABELS[pay.method]}
                        {pay.referenceNote && (
                          <p className="text-[11px] text-slate-500 mt-0.5 max-w-[180px] truncate">
                            {pay.referenceNote}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-xs font-semibold text-slate-900">
                        {formatRupiah(pay.amount)}
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        {pay.proofUrl ? (
                          <a
                            href={pay.proofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-teal-700 hover:underline font-medium"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Lihat File
                          </a>
                        ) : (
                          <span className="text-slate-400">Tanpa file</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusText
                          tone={
                            pay.status === 'dikonfirmasi'
                              ? 'positive'
                              : pay.status === 'ditolak'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {PAYMENT_RECORD_LABELS[pay.status]}
                        </StatusText>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isOwner && pay.status === 'menunggu_konfirmasi' && (
                            <>
                              <Button
                                size="sm"
                                disabled={saving}
                                onClick={() => handleConfirm(pay)}
                              >
                                <Check className="w-3.5 h-3.5" />
                                Konfirmasi
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-red-700 hover:bg-red-50"
                                onClick={() => {
                                  setRejectTarget(pay);
                                  setRejectReason('');
                                }}
                              >
                                <X className="w-3.5 h-3.5" />
                                Tolak
                              </Button>
                            </>
                          )}
                          {linkedInvoice && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setActiveDocInvoice(linkedInvoice)}
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {pay.status === 'dikonfirmasi' ? 'Kwitansi WA' : 'Invoice'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {/* Modal Dokumen Invoice / Kwitansi & Kirim WA */}
      <InvoiceDocumentModal
        invoice={liveActiveDocInvoice}
        payments={data.payments}
        student={
          liveActiveDocInvoice
            ? data.students.find((s) => s.id === liveActiveDocInvoice.studentId)
            : undefined
        }
        studentParents={data.studentParents}
        parents={data.parents}
        isOwner={isOwner}
        senderName={profile?.displayName}
        settings={settings}
        onClose={handleCloseDocModal}
        onUploadProof={(inv) => {
          handleCloseDocModal();
          setSubmittedProofWa(null);
          setStorageWarning(null);
          setProofFile(null);
          setPayInvoice(inv);
        }}
      />

      {/* Modal Pengaturan WA & Rekening Invoice */}
      <Modal
        open={settingsModal}
        title="Pengaturan Invoice & WhatsApp"
        subtitle="Disimpan pada perangkat ini sebagai template default pesan WhatsApp & tampilan invoice."
        onClose={() => setSettingsModal(false)}
      >
        <form onSubmit={handleSaveSettings} className="space-y-4">
          <Field label="Nama Lembaga / Bimbel" required>
            <input
              className={inputClass}
              value={settingsDraft.businessName}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, businessName: e.target.value })
              }
              required
            />
          </Field>
          <Field label="Subjudul / Alamat Singkat">
            <input
              className={inputClass}
              value={settingsDraft.businessAddress}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, businessAddress: e.target.value })
              }
              placeholder="Contoh: Jl. Merdeka No. 12 · Bimbel Privat & Reguler"
            />
          </Field>
          <Field
            label="Nomor WhatsApp Admin / Owner"
            hint="Digunakan wali murid saat mengirim bukti pembayaran via WhatsApp."
          >
            <input
              type="tel"
              className={`${inputClass} font-mono`}
              value={settingsDraft.adminWa}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, adminWa: e.target.value })}
              placeholder="Contoh: 081234567890"
            />
          </Field>
          <Field
            label="Informasi Rekening Transfer / QRIS"
            hint="Akan dicantumkan pada dokumen invoice cetak & pesan tagihan WhatsApp."
          >
            <textarea
              rows={3}
              className={`${inputClass} font-mono text-xs`}
              value={settingsDraft.bankInfo}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, bankInfo: e.target.value })}
              placeholder={'BCA 1234567890 a.n. RZ Bimbel\nMandiri 0987654321 a.n. RZ Bimbel'}
            />
          </Field>
          <Field label="Catatan Kaki Invoice">
            <input
              className={inputClass}
              value={settingsDraft.footerNote}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, footerNote: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setSettingsModal(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Pengaturan</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Buat Tagihan Manual */}
      <Modal open={invModal} title="Buat Tagihan Baru" onClose={() => setInvModal(false)}>
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <Field label="Pilih Paket Siswa" required>
            <select
              className={inputClass}
              value={invForm.enrollmentId}
              onChange={(e) => {
                const enr = data.enrollments.find((item) => item.id === e.target.value);
                setInvForm({
                  ...invForm,
                  enrollmentId: e.target.value,
                  amount: enr?.price || invForm.amount,
                });
              }}
              required
            >
              <option value="">-- Pilih pendaftaran siswa --</option>
              {data.enrollments.map((enr) => (
                <option key={enr.id} value={enr.id}>
                  {enr.studentName} — {enr.packageName}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Nominal Tagihan (Rp)" required>
              <input
                type="number"
                min={0}
                className={`${inputClass} font-mono`}
                value={invForm.amount}
                onChange={(e) => setInvForm({ ...invForm, amount: Number(e.target.value) })}
                required
              />
            </Field>
            <Field label="Jatuh Tempo" required>
              <input
                type="date"
                className={inputClass}
                value={invForm.dueDate}
                onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })}
                required
              />
            </Field>
          </div>
          <Field label="Catatan">
            <textarea
              rows={2}
              className={inputClass}
              value={invForm.notes}
              onChange={(e) => setInvForm({ ...invForm, notes: e.target.value })}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setInvModal(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Terbitkan Tagihan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Unggah Bukti Pembayaran + Kirim Konfirmasi WA */}
      <Modal
        open={Boolean(payInvoice)}
        title={
          submittedProofWa
            ? 'Bukti Pembayaran Terkirim'
            : `Unggah Bukti Pembayaran — ${payInvoice?.invoiceNumber || ''}`
        }
        subtitle={
          payInvoice ? `${payInvoice.studentName} · ${formatRupiah(payInvoice.amount)}` : ''
        }
        onClose={handleClosePayModal}
      >
        {submittedProofWa ? (
          <div className="space-y-5">
            <div className="flex items-start gap-3 p-4 rounded-xl border border-emerald-200 bg-emerald-50 text-xs text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-semibold text-sm">Tersimpan di sistem RZ Bimbel</p>
                <p>
                  {submittedProofWa.hasProofUrl
                    ? 'File bukti transfer telah tersimpan dan tautannya otomatis disertakan dalam pesan WhatsApp di bawah.'
                    : 'Catatan pembayaran telah tersimpan. Anda dapat langsung melampirkan foto bukti transfer saat mengirim pesan WhatsApp ke Admin.'}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <a
                href={submittedProofWa.waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Kirim Konfirmasi ke WA Admin
              </a>
              <Button variant="secondary" type="button" onClick={handleCopySubmittedWa}>
                {copiedWa ? (
                  <Check className="w-4 h-4 text-emerald-700" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedWa ? 'Disalin' : 'Salin Pesan'}
              </Button>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  const inv = submittedProofWa.invoice;
                  handleClosePayModal();
                  setActiveDocInvoice(inv);
                }}
                className="text-xs font-medium text-teal-700 hover:underline cursor-pointer"
              >
                Lihat Dokumen Invoice
              </button>
              <Button variant="secondary" size="sm" onClick={handleClosePayModal}>
                Selesai
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmitPayment} className="space-y-4">
            {storageWarning && (
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-800 leading-relaxed">
                {storageWarning}{' '}
                <a
                  href={firebaseConsoleLinks.storage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-medium"
                >
                  Buka Firebase Storage
                </a>
              </div>
            )}
            <Field label="Metode Pembayaran" required>
              <select
                className={inputClass}
                value={payForm.method}
                onChange={(e) => setPayForm({ ...payForm, method: e.target.value as PaymentMethod })}
              >
                <option value="transfer_bank">Transfer Bank</option>
                <option value="qris">QRIS</option>
                <option value="tunai">Tunai</option>
              </select>
            </Field>
            <Field
              label="File Bukti Transfer (Firebase Storage)"
              hint="Gambar JPG/PNG atau PDF, maks. 10 MB."
            >
              <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-4 h-4 text-slate-400" />
                <span className="truncate">
                  {proofFile ? proofFile.name : 'Pilih foto/PDF bukti bayar...'}
                </span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                />
              </label>
            </Field>
            <Field label="Nomor Referensi / Catatan Pembayaran">
              <input
                className={inputClass}
                value={payForm.referenceNote}
                onChange={(e) => setPayForm({ ...payForm, referenceNote: e.target.value })}
                placeholder="Contoh: Transfer BCA a.n. Siti tgl 26/12"
              />
            </Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={handleClosePayModal}>
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Mengirim...' : 'Kirim Bukti Pembayaran'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Tolak Pembayaran */}
      <Modal
        open={Boolean(rejectTarget)}
        title="Tolak Bukti Pembayaran"
        onClose={() => setRejectTarget(null)}
      >
        <form onSubmit={handleReject} className="space-y-4">
          <Field label="Alasan Penolakan" required>
            <textarea
              rows={3}
              className={inputClass}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Contoh: Nominal tidak sesuai atau foto bukti buram."
              required
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setRejectTarget(null)}>
              Batal
            </Button>
            <Button variant="danger" type="submit" disabled={saving}>
              {saving ? 'Memproses...' : 'Tolak Pembayaran'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
