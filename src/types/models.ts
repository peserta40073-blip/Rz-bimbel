import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'owner' | 'guru' | 'orang_tua' | 'pending';
export type AllowedEmailRole = 'guru' | 'orang_tua';
export type ActiveStatus = 'aktif' | 'nonaktif';
export type AttendanceStatus = 'hadir' | 'izin' | 'sakit' | 'alpa';
export type ComprehensionLevel = 'sangat_baik' | 'baik' | 'perlu_bimbingan';
export type PaymentStatus = 'belum_bayar' | 'menunggu_konfirmasi' | 'lunas';
export type InvoiceStatus = 'belum_bayar' | 'menunggu_konfirmasi' | 'lunas' | 'dibatalkan';
export type PaymentRecordStatus = 'menunggu_konfirmasi' | 'dikonfirmasi' | 'ditolak';
export type PaymentMethod = 'transfer_bank' | 'qris' | 'tunai';
export type MaterialVisibility = 'semua' | 'guru' | 'tertentu';
export type ScheduleDay = 'Senin' | 'Selasa' | 'Rabu' | 'Kamis' | 'Jumat' | 'Sabtu' | 'Minggu';
export type NotificationType =
  | 'absensi'
  | 'evaluasi'
  | 'tagihan'
  | 'pembayaran'
  | 'paket_hampir_habis'
  | 'materi'
  | 'sistem';

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  phone?: string;
  role: UserRole;
  status: ActiveStatus;
  teacherId?: string;
  parentId?: string;
  fcmToken?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AllowedEmailEntry {
  id: string;
  email: string;
  displayName: string;
  role: AllowedEmailRole;
  status: ActiveStatus;
  phone?: string;
  notes?: string;
  linkedUid?: string;
  linkedTeacherId?: string;
  linkedParentId?: string;
  accessResetCount?: number;
  passwordResetRequestedAt?: Timestamp | null;
  createdByUid: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Student {
  id: string;
  studentCode: string;
  fullName: string;
  grade: string;
  school?: string;
  birthDate?: string;
  phone?: string;
  address?: string;
  photoUrl?: string;
  storagePath?: string;
  status: ActiveStatus;
  notes?: string;
  parentUids: string[];
  teacherUids: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ParentProfile {
  id: string;
  parentUid?: string;
  fullName: string;
  email?: string;
  phone?: string;
  address?: string;
  relation?: string;
  status: ActiveStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TeacherProfile {
  id: string;
  teacherUid?: string;
  fullName: string;
  email?: string;
  phone?: string;
  subjects: string[];
  education?: string;
  status: ActiveStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StudentParentLink {
  id: string;
  studentId: string;
  parentId: string;
  parentUid?: string;
  studentName?: string;
  parentName?: string;
  relationship: string;
  isPrimary: boolean;
  createdAt?: Timestamp | null;
}

export interface TeacherStudentLink {
  id: string;
  teacherId: string;
  teacherUid?: string;
  studentId: string;
  teacherName?: string;
  studentName?: string;
  subject: string;
  status: ActiveStatus;
  createdAt?: Timestamp | null;
}

export interface StudyPackage {
  id: string;
  name: string;
  subject: string;
  level: string;
  totalSessions: number;
  price: number;
  durationMinutes: number;
  description?: string;
  status: ActiveStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Enrollment {
  id: string;
  studentId: string;
  studentName: string;
  packageId: string;
  packageName: string;
  subject?: string;
  totalSessions: number;
  usedSessions: number;
  remainingSessions: number;
  price: number;
  paidAmount: number;
  paymentStatus: PaymentStatus;
  status: 'aktif' | 'selesai' | 'nonaktif';
  parentUids: string[];
  teacherUids: string[];
  startDate?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AttendanceRecord {
  id: string;
  enrollmentId: string;
  studentId: string;
  studentName: string;
  teacherUid: string;
  teacherName: string;
  subject: string;
  sessionDate: string;
  status: AttendanceStatus;
  topic?: string;
  notes?: string;
  deductsSession: boolean;
  parentUids: string[];
  teacherUids: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ScheduleRecord {
  id: string;
  studentId: string;
  studentName: string;
  teacherUid?: string;
  teacherName: string;
  subject: string;
  dayOfWeek: ScheduleDay;
  startTime: string;
  endTime: string;
  room?: string;
  status: 'aktif' | 'selesai' | 'dibatalkan';
  parentUids: string[];
  teacherUids: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface LearningReport {
  id: string;
  studentId: string;
  studentName: string;
  teacherUid: string;
  teacherName: string;
  subject: string;
  sessionDate: string;
  topic: string;
  score: number;
  comprehension: ComprehensionLevel;
  strengths?: string;
  improvements?: string;
  homework?: string;
  parentUids: string[];
  teacherUids: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface LearningMaterial {
  id: string;
  title: string;
  description?: string;
  subject: string;
  grade?: string;
  fileUrl?: string;
  storagePath?: string;
  fileName?: string;
  fileSize?: number;
  fileType?: string;
  uploaderUid: string;
  uploaderName: string;
  visibility: MaterialVisibility;
  parentUids: string[];
  status: ActiveStatus;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  enrollmentId: string;
  studentId: string;
  studentName: string;
  packageName: string;
  amount: number;
  dueDate: string;
  status: InvoiceStatus;
  notes?: string;
  parentUids: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PaymentRecord {
  id: string;
  invoiceId: string;
  invoiceNumber?: string;
  enrollmentId: string;
  studentId: string;
  studentName: string;
  amount: number;
  method: PaymentMethod;
  proofUrl?: string;
  storagePath?: string;
  proofFileName?: string;
  referenceNote?: string;
  submittedByUid: string;
  submittedByName: string;
  status: PaymentRecordStatus;
  rejectionReason?: string;
  confirmedByUid?: string;
  parentUids: string[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface NotificationItem {
  id: string;
  recipientUid: string;
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  relatedId?: string;
  relatedCollection?: string;
  createdAt?: Timestamp | null;
}

export interface AuditLogItem {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId?: string;
  summary: string;
  createdAt?: Timestamp | null;
}

export type AppPage =
  | 'beranda'
  | 'siswa'
  | 'pengguna'
  | 'paket'
  | 'operasional'
  | 'materi'
  | 'keuangan'
  | 'admin';

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: 'Owner',
  guru: 'Guru',
  orang_tua: 'Orang Tua',
  pending: 'Menunggu Persetujuan',
};

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  hadir: 'Hadir',
  izin: 'Izin',
  sakit: 'Sakit',
  alpa: 'Alpa',
};

export const COMPREHENSION_LABELS: Record<ComprehensionLevel, string> = {
  sangat_baik: 'Sangat Baik',
  baik: 'Baik',
  perlu_bimbingan: 'Perlu Bimbingan',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  belum_bayar: 'Belum Bayar',
  menunggu_konfirmasi: 'Menunggu Konfirmasi',
  lunas: 'Lunas',
};

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  belum_bayar: 'Belum Bayar',
  menunggu_konfirmasi: 'Menunggu Konfirmasi',
  lunas: 'Lunas',
  dibatalkan: 'Dibatalkan',
};

export const PAYMENT_RECORD_LABELS: Record<PaymentRecordStatus, string> = {
  menunggu_konfirmasi: 'Menunggu Konfirmasi',
  dikonfirmasi: 'Dikonfirmasi',
  ditolak: 'Ditolak',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  transfer_bank: 'Transfer Bank',
  qris: 'QRIS',
  tunai: 'Tunai',
};

export const SCHEDULE_DAYS: ScheduleDay[] = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
];

export const SUBJECT_OPTIONS = [
  'Matematika',
  'Bahasa Indonesia',
  'Bahasa Inggris',
  'IPA / Fisika',
  'Kimia',
  'Biologi',
  'IPS / Ekonomi',
  'Calistung',
  'Informatika',
];

export const BOOTSTRAPPED_OWNER_EMAIL = 'peserta.40073@ppg.belajar.id';
