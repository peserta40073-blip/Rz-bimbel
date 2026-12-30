import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  MessageCircle,
  Printer,
  Upload,
  X,
} from 'lucide-react';
import type { BillingTemplateSettings } from '../lib/billingSettings';
import {
  buildWhatsAppUrl,
  formatDate,
  formatDateTime,
  formatRupiah,
  formatWaNumber,
} from '../lib/format';
import { buildInvoiceUrl } from '../lib/portals';
import {
  INVOICE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_RECORD_LABELS,
  type InvoiceRecord,
  type ParentProfile,
  type PaymentRecord,
  type Student,
  type StudentParentLink,
} from '../types/models';
import { Button, inputClass } from './ui/Primitives';

export function buildInvoiceWaMessage(params: {
  invoice: InvoiceRecord;
  parentName?: string;
  studentGrade?: string;
  settings: BillingTemplateSettings;
}): string {
  const { invoice, parentName, studentGrade, settings } = params;
  const link = buildInvoiceUrl(invoice.id);
  const greeting = parentName ? `Yth. Bapak/Ibu ${parentName}` : 'Yth. Bapak/Ibu Wali Murid';
  const gradeLabel = studentGrade ? ` (${studentGrade})` : '';
  const bankSection = settings.bankInfo.trim()
    ? `\n*Informasi Pembayaran:*\n${settings.bankInfo.trim()}\n`
    : '';
  const notesLine = invoice.notes ? `\nCatatan: ${invoice.notes}` : '';

  return [
    `Halo, ${greeting}.`,
    `Berikut rincian tagihan bimbingan belajar *${settings.businessName || 'RZ Bimbel'}*:`,
    '',
    `No. Invoice : *${invoice.invoiceNumber}*`,
    `Nama Siswa  : ${invoice.studentName}${gradeLabel}`,
    `Paket Les   : ${invoice.packageName}`,
    `Nominal     : *${formatRupiah(invoice.amount)}*`,
    `Jatuh Tempo : ${formatDate(invoice.dueDate)}`,
    `Status      : ${INVOICE_STATUS_LABELS[invoice.status]}${notesLine}`,
    bankSection,
    `Lihat invoice & unggah bukti pembayaran:`,
    link,
    '',
    settings.footerNote || 'Terima kasih.',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

export function buildReceiptWaMessage(params: {
  invoice: InvoiceRecord;
  payment?: PaymentRecord;
  parentName?: string;
  settings: BillingTemplateSettings;
}): string {
  const { invoice, payment, parentName, settings } = params;
  const link = buildInvoiceUrl(invoice.id);
  const greeting = parentName ? `Yth. Bapak/Ibu ${parentName}` : 'Yth. Bapak/Ibu Wali Murid';
  const paidDate = payment?.updatedAt ? formatDate(payment.updatedAt) : formatDate(invoice.updatedAt);
  const methodLabel = payment ? PAYMENT_METHOD_LABELS[payment.method] : '-';

  return [
    `Halo, ${greeting}.`,
    `Terima kasih, pembayaran untuk tagihan *${settings.businessName || 'RZ Bimbel'}* telah *LUNAS / DIKONFIRMASI*:`,
    '',
    `No. Kwitansi : *${invoice.invoiceNumber}*`,
    `Nama Siswa   : ${invoice.studentName}`,
    `Paket Les    : ${invoice.packageName}`,
    `Nominal      : *${formatRupiah(payment?.amount ?? invoice.amount)}*`,
    `Metode       : ${methodLabel}`,
    `Tanggal      : ${paidDate}`,
    `Status       : *LUNAS*`,
    '',
    `Tautan kwitansi digital:`,
    link,
    '',
    settings.footerNote || 'Terima kasih atas kepercayaan Anda.',
  ].join('\n');
}

export function buildPaymentProofWaMessage(params: {
  invoice: InvoiceRecord;
  payment?: PaymentRecord;
  senderName?: string;
  settings: BillingTemplateSettings;
}): string {
  const { invoice, payment, senderName, settings } = params;
  const link = buildInvoiceUrl(invoice.id);
  const lines = [
    `Halo Admin *${settings.businessName || 'RZ Bimbel'}*,`,
    `Saya ingin mengirimkan konfirmasi bukti pembayaran:`,
    '',
    `No. Invoice : *${invoice.invoiceNumber}*`,
    `Nama Siswa  : ${invoice.studentName}`,
    `Paket Les   : ${invoice.packageName}`,
    `Nominal     : *${formatRupiah(payment?.amount ?? invoice.amount)}*`,
  ];

  if (payment) {
    lines.push(`Metode      : ${PAYMENT_METHOD_LABELS[payment.method]}`);
    if (payment.referenceNote) {
      lines.push(`Referensi   : ${payment.referenceNote}`);
    }
    if (payment.proofUrl) {
      lines.push(`Bukti Bayar : ${payment.proofUrl}`);
    }
  } else {
    lines.push(`Status      : ${INVOICE_STATUS_LABELS[invoice.status]}`);
    lines.push(`(Lampiran foto/PDF bukti transfer saya sertakan di chat ini)`);
  }

  lines.push('');
  lines.push(`Tautan invoice: ${link}`);
  if (senderName) {
    lines.push(`Pengirim: ${senderName}`);
  }
  return lines.join('\n');
}

export function InvoiceDocumentModal({
  invoice,
  payments,
  student,
  studentParents,
  parents,
  isOwner,
  senderName,
  settings,
  onClose,
  onUploadProof,
}: {
  invoice: InvoiceRecord | null;
  payments: PaymentRecord[];
  student?: Student;
  studentParents: StudentParentLink[];
  parents: ParentProfile[];
  isOwner: boolean;
  senderName?: string;
  settings: BillingTemplateSettings;
  onClose: () => void;
  onUploadProof?: (inv: InvoiceRecord) => void;
}) {
  const linkedParents = useMemo(() => {
    if (!invoice) return [];
    const links = studentParents.filter((l) => l.studentId === invoice.studentId);
    const items: Array<{ id: string; name: string; phone: string; relation: string }> = [];
    for (const link of links) {
      const p = parents.find((item) => item.id === link.parentId);
      if (p) {
        items.push({
          id: p.id,
          name: p.fullName,
          phone: p.phone || '',
          relation: link.relationship || p.relation || 'Wali',
        });
      }
    }
    // Fallback: match by parentUids if link table doesn't contain it
    if (items.length === 0 && invoice.parentUids?.length) {
      for (const p of parents) {
        if (p.parentUid && invoice.parentUids.includes(p.parentUid)) {
          items.push({
            id: p.id,
            name: p.fullName,
            phone: p.phone || '',
            relation: p.relation || 'Wali',
          });
        }
      }
    }
    return items;
  }, [invoice, studentParents, parents]);

  const [selectedParentId, setSelectedParentId] = useState<string>('');
  const [targetWa, setTargetWa] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'msg' | 'link' | null>(null);

  useEffect(() => {
    if (!invoice) return;
    if (isOwner) {
      const firstParent = linkedParents[0];
      setSelectedParentId(firstParent?.id || '');
      setTargetWa(firstParent?.phone || '');
    } else {
      setSelectedParentId('');
      setTargetWa(settings.adminWa || '');
    }
  }, [invoice, isOwner, linkedParents, settings.adminWa]);

  if (!invoice) return null;

  const selectedParent = linkedParents.find((p) => p.id === selectedParentId) || linkedParents[0];
  const relatedPayments = payments.filter((p) => p.invoiceId === invoice.id);
  const confirmedPayment = relatedPayments.find((p) => p.status === 'dikonfirmasi');
  const latestPayment = confirmedPayment || relatedPayments[0];
  const isPaid = invoice.status === 'lunas';

  const invoiceUrl = buildInvoiceUrl(invoice.id);
  const waMessage = isOwner
    ? isPaid
      ? buildReceiptWaMessage({
          invoice,
          payment: confirmedPayment || latestPayment,
          parentName: selectedParent?.name,
          settings,
        })
      : buildInvoiceWaMessage({
          invoice,
          parentName: selectedParent?.name,
          studentGrade: student?.grade,
          settings,
        })
    : buildPaymentProofWaMessage({
        invoice,
        payment: latestPayment,
        senderName,
        settings,
      });

  const waUrl = buildWhatsAppUrl(targetWa, waMessage);
  const waTagihanFallbackUrl = isOwner && isPaid
    ? buildWhatsAppUrl(
        targetWa,
        buildInvoiceWaMessage({
          invoice,
          parentName: selectedParent?.name,
          studentGrade: student?.grade,
          settings,
        })
      )
    : '';

  const normalizedPhone = formatWaNumber(targetWa);

  const handleCopy = async (kind: 'msg' | 'link') => {
    try {
      await navigator.clipboard.writeText(kind === 'msg' ? waMessage : invoiceUrl);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard failure in restricted iframes
    }
  };

  const handlePrint = () => {
    document.body.classList.add('printing-invoice');
    const cleanup = () => {
      document.body.classList.remove('printing-invoice');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1500);
  };

  const statusToneClass =
    invoice.status === 'lunas'
      ? 'text-emerald-700 border-emerald-300 bg-emerald-50/60'
      : invoice.status === 'menunggu_konfirmasi'
        ? 'text-amber-700 border-amber-300 bg-amber-50/60'
        : invoice.status === 'dibatalkan'
          ? 'text-slate-600 border-slate-300 bg-slate-50'
          : 'text-red-700 border-red-300 bg-red-50/60';

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-900/50 p-3 sm:p-5 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-xl my-auto max-h-[94vh] flex flex-col overflow-hidden">
        {/* Modal Top Bar (hidden on print) */}
        <div className="no-print flex items-center justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/70">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              {isPaid ? 'Kwitansi Pembayaran' : 'Dokumen Invoice Tagihan'}
            </h2>
            <p className="text-xs text-slate-500 font-mono mt-0.5">{invoice.invoiceNumber}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handlePrint}>
              <Printer className="w-3.5 h-3.5" />
              Cetak / PDF
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer"
              aria-label="Tutup invoice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Printable Invoice Sheet */}
          <div
            id="invoice-print-sheet"
            className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6"
          >
            {/* Brand & Title */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200">
              <div>
                <p className="font-display text-xl font-semibold tracking-tight text-slate-900">
                  {settings.businessName || 'RZ Bimbel'}
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs leading-relaxed">
                  {settings.businessAddress || 'Bimbingan Belajar Privat & Reguler'}
                </p>
                {settings.adminWa && (
                  <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                    WA Admin: {settings.adminWa}
                  </p>
                )}
              </div>

              <div className="sm:text-right space-y-1.5">
                <p className="text-xs font-semibold tracking-widest uppercase text-slate-500">
                  {isPaid ? 'KWITANSI PEMBAYARAN' : 'INVOICE TAGIHAN'}
                </p>
                <p className="font-mono text-sm font-semibold text-slate-900">
                  {invoice.invoiceNumber}
                </p>
                <div className="sm:flex sm:justify-end pt-1">
                  <span
                    className={`inline-block text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 border rounded ${statusToneClass}`}
                  >
                    {INVOICE_STATUS_LABELS[invoice.status]}
                  </span>
                </div>
              </div>
            </div>

            {/* Recipient & Dates */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div className="space-y-1">
                <p className="text-slate-400 uppercase tracking-wider text-[10px] font-semibold">
                  Ditagihkan Kepada
                </p>
                <p className="text-sm font-semibold text-slate-900">
                  {selectedParent?.name || `Wali Murid ${invoice.studentName}`}
                </p>
                {selectedParent?.phone && (
                  <p className="font-mono text-slate-600 tabular-nums">{selectedParent.phone}</p>
                )}
                <p className="text-slate-600 pt-1">
                  Siswa: <span className="font-medium text-slate-900">{invoice.studentName}</span>
                  {student?.grade ? ` · ${student.grade}` : ''}
                  {student?.studentCode ? ` (${student.studentCode})` : ''}
                </p>
              </div>

              <div className="space-y-2 sm:text-right">
                <div className="flex sm:justify-end justify-between gap-6">
                  <span className="text-slate-500">Tanggal Terbit</span>
                  <span className="font-mono text-slate-900 tabular-nums">
                    {formatDate(invoice.createdAt)}
                  </span>
                </div>
                <div className="flex sm:justify-end justify-between gap-6">
                  <span className="text-slate-500">Jatuh Tempo</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatDate(invoice.dueDate)}
                  </span>
                </div>
                {isPaid && (
                  <div className="flex sm:justify-end justify-between gap-6">
                    <span className="text-slate-500">Tanggal Lunas</span>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                      {formatDate(confirmedPayment?.updatedAt || invoice.updatedAt)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Line Items Table */}
            <div className="border-t border-b border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-2.5 pr-4 font-semibold">Deskripsi Layanan</th>
                    <th className="py-2.5 text-right font-semibold">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-4 pr-4">
                      <p className="text-sm font-medium text-slate-900">{invoice.packageName}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Biaya bimbingan belajar a.n. {invoice.studentName}
                      </p>
                      {invoice.notes && (
                        <p className="text-xs text-slate-600 mt-1.5 italic">
                          Catatan: {invoice.notes}
                        </p>
                      )}
                    </td>
                    <td className="py-4 text-right font-mono tabular-nums text-sm font-semibold text-slate-900 align-top whitespace-nowrap">
                      {formatRupiah(invoice.amount)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Total */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <div className="text-xs text-slate-600 max-w-sm space-y-1.5">
                {!isPaid && settings.bankInfo.trim() && (
                  <>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Informasi Pembayaran
                    </p>
                    <p className="whitespace-pre-line font-mono text-[11px] leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      {settings.bankInfo.trim()}
                    </p>
                  </>
                )}
                {isPaid && confirmedPayment && (
                  <p className="text-emerald-800 leading-relaxed">
                    Diterima melalui{' '}
                    <span className="font-semibold">
                      {PAYMENT_METHOD_LABELS[confirmedPayment.method]}
                    </span>
                    {confirmedPayment.referenceNote ? ` (${confirmedPayment.referenceNote})` : ''}.
                  </p>
                )}
              </div>

              <div className="sm:text-right shrink-0">
                <p className="text-xs text-slate-500">
                  {isPaid ? 'Total Dibayar' : 'Total Tagihan'}
                </p>
                <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-0.5">
                  {formatRupiah(invoice.amount)}
                </p>
              </div>
            </div>

            {/* Related Payments History & Proof */}
            {relatedPayments.length > 0 && (
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Riwayat Bukti Pembayaran
                </p>
                <div className="space-y-2">
                  {relatedPayments.map((pay) => (
                    <div
                      key={pay.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="font-medium text-slate-900">
                          {PAYMENT_METHOD_LABELS[pay.method]} ·{' '}
                          <span className="font-mono tabular-nums">{formatRupiah(pay.amount)}</span>
                        </p>
                        <p className="text-slate-500">
                          {pay.submittedByName} · {formatDateTime(pay.createdAt)}
                          {pay.referenceNote ? ` · ${pay.referenceNote}` : ''}
                        </p>
                        {pay.rejectionReason && (
                          <p className="text-red-700">Alasan ditolak: {pay.rejectionReason}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {pay.proofUrl && (
                          <a
                            href={pay.proofUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="no-print inline-flex items-center gap-1 text-teal-700 hover:underline font-medium"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Lihat Bukti
                          </a>
                        )}
                        <span
                          className={`font-medium ${
                            pay.status === 'dikonfirmasi'
                              ? 'text-emerald-700'
                              : pay.status === 'ditolak'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {PAYMENT_RECORD_LABELS[pay.status]}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Footer Note */}
            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
              <p>{settings.footerNote}</p>
              <p className="font-mono text-slate-400 shrink-0">Ref: {invoice.id}</p>
            </div>
          </div>

          {/* WhatsApp Dispatch Panel (hidden on print) */}
          <div className="no-print bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {isOwner
                    ? isPaid
                      ? 'Kirim Kwitansi ke WhatsApp Wali Murid'
                      : 'Kirim Tagihan ke WhatsApp Wali Murid'
                    : 'Konfirmasi & Kirim Bukti ke WhatsApp Admin'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  {isOwner
                    ? 'Pesan mencakup rincian tagihan, rekening pembayaran, dan tautan langsung invoice.'
                    : 'Kirim tautan invoice dan bukti pembayaran yang telah diunggah langsung ke WhatsApp Admin.'}
                </p>
              </div>
            </div>

            {isOwner && linkedParents.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {linkedParents.map((p) => {
                  const active = p.id === selectedParent?.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setSelectedParentId(p.id);
                        setTargetWa(p.phone);
                      }}
                      className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer transition-colors ${
                        active
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {p.name} ({p.relation})
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-6 space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  {isOwner ? 'Nomor WhatsApp Orang Tua / Wali' : 'Nomor WhatsApp Admin RZ Bimbel'}
                </label>
                <input
                  type="tel"
                  className={`${inputClass} font-mono`}
                  value={targetWa}
                  onChange={(e) => setTargetWa(e.target.value)}
                  placeholder="Contoh: 081234567890"
                />
                {!normalizedPhone && (
                  <p className="text-[11px] text-amber-700">
                    {isOwner
                      ? 'Nomor WA belum tersimpan di profil wali. Isi manual atau kosongkan untuk memilih kontak langsung di WhatsApp.'
                      : 'Nomor WA Admin belum diatur. Isi manual atau minta Owner mengaturnya di menu Pengaturan WA.'}
                  </p>
                )}
              </div>

              <div className="sm:col-span-6 flex flex-wrap gap-2">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <MessageCircle className="w-4 h-4" />
                  {isOwner
                    ? isPaid
                      ? 'Kirim Kwitansi ke WA'
                      : 'Kirim Tagihan ke WA'
                    : 'Kirim Bukti ke WA'}
                </a>

                {!isOwner && invoice.status === 'belum_bayar' && onUploadProof && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => onUploadProof(invoice)}
                  >
                    <Upload className="w-4 h-4" />
                    Unggah Bukti
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
              <Button variant="secondary" size="sm" onClick={() => handleCopy('msg')}>
                {copiedKey === 'msg' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedKey === 'msg' ? 'Pesan WA Disalin' : 'Salin Pesan WA'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => handleCopy('link')}>
                {copiedKey === 'link' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Link2 className="w-3.5 h-3.5" />
                )}
                {copiedKey === 'link' ? 'Link Disalin' : 'Salin Link Invoice'}
              </Button>
              {isOwner && isPaid && waTagihanFallbackUrl && (
                <a
                  href={waTagihanFallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors"
                >
                  Kirim Ulang Rincian Tagihan
                </a>
              )}
              {isOwner && invoice.status === 'belum_bayar' && onUploadProof && (
                <button
                  type="button"
                  onClick={() => onUploadProof(invoice)}
                  className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Input / Unggah Bukti Manual
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
