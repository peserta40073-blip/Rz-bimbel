import {
  Briefcase,
  GraduationCap,
  HeartHandshake,
  type LucideIcon,
} from 'lucide-react';

export type PortalKey = 'owner' | 'guru' | 'orang_tua';

export interface PortalDefinition {
  key: PortalKey;
  slug: 'owner' | 'guru' | 'wali';
  title: string;
  shortLabel: string;
  tagline: string;
  description: string;
  highlights: string[];
  icon: LucideIcon;
  // Tailwind class sets (static strings so Tailwind v4 compiles them cleanly)
  accentBg: string;
  accentBgHover: string;
  accentSoftBg: string;
  accentSoftText: string;
  accentText: string;
  accentBorder: string;
  accentIconColor: string;
  accentBar: string;
}

export const PORTAL_DEFINITIONS: Record<PortalKey, PortalDefinition> = {
  owner: {
    key: 'owner',
    slug: 'owner',
    title: 'Portal Owner',
    shortLabel: 'Owner',
    tagline: 'Pusat kendali operasional & keuangan RZ Bimbel',
    description:
      'Kelola data induk siswa, guru, wali murid, pendaftaran paket, verifikasi pembayaran, hak akses akun, audit log, dan cadangan database.',
    highlights: [
      'Verifikasi bukti pembayaran & lunas otomatis',
      'Pengaturan akun, peran & relasi siswa',
      'Audit log & cadangan JSON Firestore',
    ],
    icon: Briefcase,
    accentBg: 'bg-sky-600',
    accentBgHover: 'hover:bg-sky-700',
    accentSoftBg: 'bg-sky-50',
    accentSoftText: 'text-sky-800',
    accentText: 'text-sky-700',
    accentBorder: 'border-sky-200',
    accentIconColor: 'text-sky-600',
    accentBar: 'bg-sky-500',
  },
  guru: {
    key: 'guru',
    slug: 'guru',
    title: 'Portal Guru',
    shortLabel: 'Guru',
    tagline: 'Ruang kerja pengajar untuk siswa binaan',
    description:
      'Catat kehadiran siswa per pertemuan, susun laporan perkembangan belajar, kelola jadwal mengajar, dan bagikan materi digital secara real-time.',
    highlights: [
      'Absensi otomatis memotong kuota paket',
      'Input evaluasi & nilai pemahaman siswa',
      'Unggah modul dan tugas belajar',
    ],
    icon: GraduationCap,
    accentBg: 'bg-orange-600',
    accentBgHover: 'hover:bg-orange-700',
    accentSoftBg: 'bg-orange-50',
    accentSoftText: 'text-orange-800',
    accentText: 'text-orange-700',
    accentBorder: 'border-orange-200',
    accentIconColor: 'text-orange-600',
    accentBar: 'bg-orange-500',
  },
  orang_tua: {
    key: 'orang_tua',
    slug: 'wali',
    title: 'Portal Wali Murid',
    shortLabel: 'Wali Murid',
    tagline: 'Pantau kehadiran, perkembangan & tagihan anak',
    description:
      'Lihat kehadiran anak secara langsung, pantau sisa pertemuan paket les, baca rapor evaluasi guru, akses materi, dan unggah bukti pembayaran.',
    highlights: [
      'Pantau absensi & evaluasi guru real-time',
      'Pengingat sisa pertemuan ≤ 2 sesi',
      'Cek tagihan & unggah bukti bayar',
    ],
    icon: HeartHandshake,
    accentBg: 'bg-emerald-600',
    accentBgHover: 'hover:bg-emerald-700',
    accentSoftBg: 'bg-emerald-50',
    accentSoftText: 'text-emerald-800',
    accentText: 'text-emerald-700',
    accentBorder: 'border-emerald-200',
    accentIconColor: 'text-emerald-600',
    accentBar: 'bg-emerald-500',
  },
};

export const PORTAL_LIST: PortalDefinition[] = [
  PORTAL_DEFINITIONS.owner,
  PORTAL_DEFINITIONS.guru,
  PORTAL_DEFINITIONS.orang_tua,
];

export function parsePortalFromLocation(): PortalKey | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const queryPortal = (params.get('portal') || '').trim().toLowerCase();
  const candidate = hash || queryPortal;

  if (candidate.startsWith('owner')) return 'owner';
  if (candidate.startsWith('guru') || candidate.startsWith('teacher')) return 'guru';
  if (candidate.startsWith('wali') || candidate.startsWith('orang_tua') || candidate.startsWith('parent')) {
    return 'orang_tua';
  }
  return null;
}

export function buildPortalUrl(portal: PortalKey): string {
  const def = PORTAL_DEFINITIONS[portal];
  if (typeof window === 'undefined') return `#/${def.slug}`;
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/${def.slug}`;
}

export function setPortalHash(portal: PortalKey | null): void {
  if (typeof window === 'undefined') return;
  if (!portal) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
    return;
  }
  const slug = PORTAL_DEFINITIONS[portal].slug;
  window.location.hash = `/${slug}`;
}

export function parseStudentIdFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#\/?/, '').trim();
  const match = hash.match(/^siswa\/([a-zA-Z0-9_-]{1,128})$/);
  if (match) return match[1];
  const params = new URLSearchParams(window.location.search);
  const queryId = (params.get('siswa') || '').trim();
  if (/^[a-zA-Z0-9_-]{1,128}$/.test(queryId)) return queryId;
  return null;
}

export function buildStudentUrl(studentId: string): string {
  const safeId = studentId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (typeof window === 'undefined') return `#/siswa/${safeId}`;
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/siswa/${safeId}`;
}

export function setStudentHash(studentId: string | null): void {
  if (typeof window === 'undefined') return;
  if (!studentId) {
    window.location.hash = '';
    return;
  }
  const safeId = studentId.replace(/[^a-zA-Z0-9_-]/g, '');
  window.location.hash = `/siswa/${safeId}`;
}

export function parseInvoiceIdFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#\/?/, '').trim();
  const match = hash.match(/^(?:tagihan|invoice)\/([a-zA-Z0-9_-]{1,128})$/i);
  if (match) return match[1];
  const params = new URLSearchParams(window.location.search);
  const queryId = (params.get('tagihan') || params.get('invoice') || '').trim();
  if (/^[a-zA-Z0-9_-]{1,128}$/.test(queryId)) return queryId;
  return null;
}

export function buildInvoiceUrl(invoiceId: string): string {
  const safeId = invoiceId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (typeof window === 'undefined') return `#/tagihan/${safeId}`;
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/tagihan/${safeId}`;
}

export function setInvoiceHash(invoiceId: string | null): void {
  if (typeof window === 'undefined') return;
  if (!invoiceId) {
    window.location.hash = '';
    return;
  }
  const safeId = invoiceId.replace(/[^a-zA-Z0-9_-]/g, '');
  window.location.hash = `/tagihan/${safeId}`;
}

