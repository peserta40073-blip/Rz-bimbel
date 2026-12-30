import { useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle } from 'lucide-react';
import { buildPortalUrl, PORTAL_LIST, type PortalKey } from '../lib/portals';
import { Modal } from './ui/Primitives';

export function SharePortalsModal({
  open,
  onClose,
  onOpenPreview,
}: {
  open: boolean;
  onClose: () => void;
  onOpenPreview: (portal: PortalKey) => void;
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard may be unavailable
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tautan Portal Khusus RZ Bimbel"
      subtitle="Bagikan tautan portal yang sesuai kepada Guru dan Wali Murid. Keamanan akses tetap dijaga oleh Firebase Security Rules."
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {PORTAL_LIST.map((portal) => {
          const Icon = portal.icon;
          const url = buildPortalUrl(portal.key);
          const waMessage =
            portal.key === 'guru'
              ? `Halo Bapak/Ibu Guru, silakan masuk ke Portal Guru RZ Bimbel untuk mengisi absensi, evaluasi perkembangan siswa, dan mengunggah materi: ${url}`
              : portal.key === 'orang_tua'
                ? `Halo Bapak/Ibu Wali Murid, silakan pantau kehadiran, sisa paket les, laporan perkembangan, dan tagihan anak melalui Portal Wali Murid RZ Bimbel: ${url}`
                : `Tautan Portal Owner RZ Bimbel: ${url}`;

          return (
            <div
              key={portal.key}
              className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-lg ${portal.accentSoftBg} ${portal.accentIconColor} flex items-center justify-center shrink-0`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      {portal.title}
                    </h3>
                    <p className="text-xs text-slate-500">{portal.tagline}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onOpenPreview(portal.key);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 shrink-0 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Pratinjau
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  readOnly
                  value={url}
                  className="flex-1 px-3 py-2 text-xs font-mono text-slate-700 bg-white border border-slate-200 rounded-lg"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyText(`url_${portal.key}`, url)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    {copiedKey === `url_${portal.key}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === `url_${portal.key}` ? 'Disalin' : 'Salin Link'}
                  </button>
                  {portal.key !== 'owner' && (
                    <button
                      type="button"
                      onClick={() => copyText(`wa_${portal.key}`, waMessage)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
                    >
                      {copiedKey === `wa_${portal.key}` ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <MessageCircle className="w-3.5 h-3.5" />
                      )}
                      {copiedKey === `wa_${portal.key}` ? 'Teks Disalin' : 'Pesan WA'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
