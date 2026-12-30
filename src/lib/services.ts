import { sendPasswordResetEmail } from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, createSafeId, db, handleFirestoreError, OperationType } from './firebase';
import { addDaysIso, clip, makeInvoiceNumber, todayIso } from './format';
import {
  BOOTSTRAPPED_OWNER_EMAIL,
  type AllowedEmailEntry,
  type AllowedEmailRole,
  type AttendanceStatus,
  type ComprehensionLevel,
  type Enrollment,
  type InvoiceRecord,
  type MaterialVisibility,
  type NotificationType,
  type PaymentMethod,
  type PaymentRecord,
  type ScheduleDay,
  type Student,
  type StudyPackage,
  type UserProfile,
  type UserRole,
} from '../types/models';

export const EMAIL_ID_REGEX = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailFormat(email: string): boolean {
  const clean = normalizeEmail(email);
  return clean.length >= 5 && clean.length <= 180 && EMAIL_ID_REGEX.test(clean);
}

export interface ActorInfo {
  uid: string;
  displayName: string;
  role: UserRole;
}

export async function writeAuditLog(
  actor: ActorInfo,
  action: string,
  entityType: string,
  summary: string,
  entityId?: string
): Promise<void> {
  if (actor.role === 'pending') return;
  const logId = createSafeId('log');
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      actorUid: actor.uid,
      actorName: clip(actor.displayName || 'Pengguna', 120),
      actorRole: actor.role,
      action: clip(action, 80),
      entityType: clip(entityType, 60),
      ...(entityId ? { entityId: clip(entityId, 128) } : {}),
      summary: clip(summary, 600),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Gagal menulis audit log:', error);
  }
}

export async function createNotification(payload: {
  recipientUid: string;
  title: string;
  message: string;
  type: NotificationType;
  relatedId?: string;
  relatedCollection?: string;
}): Promise<void> {
  const notifId = createSafeId('ntf');
  try {
    await setDoc(doc(db, 'notifications', notifId), {
      recipientUid: clip(payload.recipientUid, 128),
      title: clip(payload.title, 160),
      message: clip(payload.message, 600),
      type: payload.type,
      isRead: false,
      ...(payload.relatedId ? { relatedId: clip(payload.relatedId, 128) } : {}),
      ...(payload.relatedCollection
        ? { relatedCollection: clip(payload.relatedCollection, 60) }
        : {}),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Gagal membuat notifikasi:', error);
  }
}

/**
 * Mendaftarkan siswa ke paket belajar & membuat tagihan otomatis secara atomik.
 */
export async function enrollStudentWithInvoice(
  actor: ActorInfo,
  params: {
    student: Student;
    pkg: StudyPackage;
    dueDate?: string;
    startDate?: string;
    notes?: string;
  }
): Promise<{ enrollmentId: string; invoiceId: string; invoiceNumber: string }> {
  const enrollmentId = createSafeId('enr');
  const invoiceId = createSafeId('inv');
  const invoiceNumber = makeInvoiceNumber();
  const dueDate = params.dueDate || addDaysIso(7);
  const startDate = params.startDate || todayIso();

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'enrollments', enrollmentId), {
      studentId: params.student.id,
      studentName: clip(params.student.fullName, 120),
      packageId: params.pkg.id,
      packageName: clip(params.pkg.name, 120),
      subject: clip(params.pkg.subject, 80),
      totalSessions: params.pkg.totalSessions,
      usedSessions: 0,
      remainingSessions: params.pkg.totalSessions,
      price: params.pkg.price,
      paidAmount: 0,
      paymentStatus: 'belum_bayar',
      status: 'aktif',
      parentUids: (params.student.parentUids || []).slice(0, 5),
      teacherUids: (params.student.teacherUids || []).slice(0, 10),
      startDate,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'invoices', invoiceId), {
      invoiceNumber,
      enrollmentId,
      studentId: params.student.id,
      studentName: clip(params.student.fullName, 120),
      packageName: clip(params.pkg.name, 120),
      amount: params.pkg.price,
      dueDate,
      status: 'belum_bayar',
      notes: clip(params.notes || `Tagihan otomatis paket ${params.pkg.name} (${params.pkg.totalSessions} pertemuan).`, 500),
      parentUids: (params.student.parentUids || []).slice(0, 5),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const parentUid of (params.student.parentUids || []).slice(0, 5)) {
      const notifId = createSafeId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        recipientUid: parentUid,
        title: `Tagihan Baru: ${invoiceNumber}`,
        message: `Paket ${params.pkg.name} untuk ${params.student.fullName} telah dibuat. Jatuh tempo ${dueDate}.`,
        type: 'tagihan',
        isRead: false,
        relatedId: invoiceId,
        relatedCollection: 'invoices',
        createdAt: serverTimestamp(),
      });
    }

    const logId = createSafeId('log');
    batch.set(doc(db, 'audit_logs', logId), {
      actorUid: actor.uid,
      actorName: clip(actor.displayName, 120),
      actorRole: actor.role,
      action: 'BUAT_ENROLLMENT_TAGIHAN',
      entityType: 'enrollments',
      entityId: enrollmentId,
      summary: `Mendaftarkan ${params.student.fullName} pada paket ${params.pkg.name} (${params.pkg.totalSessions} sesi) dan menerbitkan ${invoiceNumber}.`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { enrollmentId, invoiceId, invoiceNumber };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'enrollments');
  }
}

/**
 * Mencatat absensi per sesi menggunakan Firestore Transaction agar sisa pertemuan selalu konsisten.
 * Otomatis mengirim notifikasi saat sisa pertemuan tinggal <= 2.
 */
export async function recordAttendanceWithPackageSync(
  actor: ActorInfo,
  params: {
    enrollment: Enrollment;
    subject: string;
    sessionDate: string;
    status: AttendanceStatus;
    topic?: string;
    notes?: string;
    deductsSession: boolean;
  }
): Promise<{ attendanceId: string; remainingSessions: number }> {
  const attendanceId = createSafeId('att');
  const enrollmentRef = doc(db, 'enrollments', params.enrollment.id);
  const attendanceRef = doc(db, 'attendance', attendanceId);

  try {
    const result = await runTransaction(db, async (tx) => {
      const enrSnap = await tx.get(enrollmentRef);
      if (!enrSnap.exists()) {
        throw new Error('Data pendaftaran paket tidak ditemukan.');
      }
      const enr = enrSnap.data() as Omit<Enrollment, 'id'>;
      const shouldDeduct = params.deductsSession && enr.remainingSessions > 0;
      if (params.deductsSession && enr.remainingSessions <= 0) {
        throw new Error('Kuota pertemuan paket ini sudah habis (sisa 0).');
      }

      const nextUsed = shouldDeduct ? enr.usedSessions + 1 : enr.usedSessions;
      const nextRemaining = shouldDeduct ? enr.remainingSessions - 1 : enr.remainingSessions;
      const nextStatus = nextRemaining === 0 ? 'selesai' : enr.status;

      tx.set(attendanceRef, {
        enrollmentId: params.enrollment.id,
        studentId: enr.studentId,
        studentName: clip(enr.studentName, 120),
        teacherUid: actor.uid,
        teacherName: clip(actor.displayName, 120),
        subject: clip(params.subject, 80),
        sessionDate: params.sessionDate,
        status: params.status,
        topic: clip(params.topic, 200),
        notes: clip(params.notes, 800),
        deductsSession: shouldDeduct,
        parentUids: (enr.parentUids || []).slice(0, 5),
        teacherUids: (enr.teacherUids || []).slice(0, 10),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (shouldDeduct) {
        tx.update(enrollmentRef, {
          usedSessions: nextUsed,
          remainingSessions: nextRemaining,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }

      return { remainingSessions: nextRemaining, parentUids: enr.parentUids || [], studentName: enr.studentName, packageName: enr.packageName };
    });

    // Notifikasi real-time ke orang tua & peringatan kuota <= 2
    const statusText =
      params.status === 'hadir'
        ? 'Hadir'
        : params.status === 'izin'
          ? 'Izin'
          : params.status === 'sakit'
            ? 'Sakit'
            : 'Alpa';

    for (const parentUid of result.parentUids.slice(0, 5)) {
      await createNotification({
        recipientUid: parentUid,
        title: `Absensi ${result.studentName}: ${statusText}`,
        message: `Sesi ${params.subject} pada ${params.sessionDate} tercatat ${statusText}. Sisa paket: ${result.remainingSessions} pertemuan.`,
        type: 'absensi',
        relatedId: attendanceId,
        relatedCollection: 'attendance',
      });
    }

    if (params.deductsSession && result.remainingSessions <= 2) {
      const alertTitle =
        result.remainingSessions === 0
          ? `Kuota Habis: ${result.studentName}`
          : `Sisa Paket Tinggal ${result.remainingSessions}x: ${result.studentName}`;
      const alertMsg = `Paket ${result.packageName} milik ${result.studentName} tersisa ${result.remainingSessions} pertemuan. Silakan siapkan perpanjangan paket.`;

      await createNotification({
        recipientUid: 'owner_broadcast',
        title: alertTitle,
        message: alertMsg,
        type: 'paket_hampir_habis',
        relatedId: params.enrollment.id,
        relatedCollection: 'enrollments',
      });

      for (const parentUid of result.parentUids.slice(0, 5)) {
        await createNotification({
          recipientUid: parentUid,
          title: alertTitle,
          message: alertMsg,
          type: 'paket_hampir_habis',
          relatedId: params.enrollment.id,
          relatedCollection: 'enrollments',
        });
      }
    }

    await writeAuditLog(
      actor,
      'INPUT_ABSENSI',
      'attendance',
      `Mencatat absensi ${statusText} untuk ${result.studentName} (${params.subject}, ${params.sessionDate}). Sisa kuota: ${result.remainingSessions}.`,
      attendanceId
    );

    return { attendanceId, remainingSessions: result.remainingSessions };
  } catch (error) {
    if (error instanceof Error && error.message.includes('Kuota pertemuan')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'attendance');
  }
}

/**
 * Mengunggah/mengirim bukti pembayaran orang tua & memperbarui status tagihan secara atomik.
 */
export async function submitPaymentProof(
  actor: ActorInfo,
  params: {
    invoice: InvoiceRecord;
    method: PaymentMethod;
    amount: number;
    proofUrl?: string;
    storagePath?: string;
    proofFileName?: string;
    referenceNote?: string;
  }
): Promise<string> {
  const paymentId = createSafeId('pay');
  const invoiceRef = doc(db, 'invoices', params.invoice.id);
  const enrollmentRef = doc(db, 'enrollments', params.invoice.enrollmentId);
  const paymentRef = doc(db, 'payments', paymentId);

  try {
    await runTransaction(db, async (tx) => {
      const invSnap = await tx.get(invoiceRef);
      if (!invSnap.exists()) {
        throw new Error('Tagihan tidak ditemukan.');
      }
      const inv = invSnap.data() as Omit<InvoiceRecord, 'id'>;
      if (inv.status === 'lunas') {
        throw new Error('Tagihan ini sudah berstatus lunas.');
      }

      tx.set(paymentRef, {
        invoiceId: params.invoice.id,
        invoiceNumber: clip(inv.invoiceNumber, 40),
        enrollmentId: inv.enrollmentId,
        studentId: inv.studentId,
        studentName: clip(inv.studentName, 120),
        amount: params.amount,
        method: params.method,
        ...(params.proofUrl ? { proofUrl: clip(params.proofUrl, 800) } : {}),
        ...(params.storagePath ? { storagePath: clip(params.storagePath, 400) } : {}),
        ...(params.proofFileName ? { proofFileName: clip(params.proofFileName, 200) } : {}),
        ...(params.referenceNote ? { referenceNote: clip(params.referenceNote, 400) } : {}),
        submittedByUid: actor.uid,
        submittedByName: clip(actor.displayName, 120),
        status: 'menunggu_konfirmasi',
        parentUids: (inv.parentUids || []).slice(0, 5),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(invoiceRef, {
        status: 'menunggu_konfirmasi',
        updatedAt: serverTimestamp(),
      });

      tx.update(enrollmentRef, {
        paymentStatus: 'menunggu_konfirmasi',
        updatedAt: serverTimestamp(),
      });
    });

    await createNotification({
      recipientUid: 'owner_broadcast',
      title: `Bukti Bayar Masuk: ${params.invoice.invoiceNumber}`,
      message: `${actor.displayName} mengunggah bukti pembayaran untuk ${params.invoice.studentName}. Menunggu konfirmasi Owner.`,
      type: 'pembayaran',
      relatedId: paymentId,
      relatedCollection: 'payments',
    });

    await writeAuditLog(
      actor,
      'UNGGAH_BUKTI_BAYAR',
      'payments',
      `Mengirim bukti pembayaran untuk ${params.invoice.invoiceNumber} (${params.invoice.studentName}).`,
      paymentId
    );

    return paymentId;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Tagihan') || error.message.includes('lunas'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, 'payments');
  }
}

/**
 * Konfirmasi atau penolakan pembayaran oleh Owner secara atomik.
 */
export async function confirmOrRejectPayment(
  actor: ActorInfo,
  payment: PaymentRecord,
  decision: 'dikonfirmasi' | 'ditolak',
  rejectionReason?: string
): Promise<void> {
  const paymentRef = doc(db, 'payments', payment.id);
  const invoiceRef = doc(db, 'invoices', payment.invoiceId);
  const enrollmentRef = doc(db, 'enrollments', payment.enrollmentId);

  try {
    await runTransaction(db, async (tx) => {
      const enrSnap = await tx.get(enrollmentRef);
      const enrData = enrSnap.exists() ? (enrSnap.data() as Omit<Enrollment, 'id'>) : null;

      tx.update(paymentRef, {
        status: decision,
        confirmedByUid: actor.uid,
        ...(decision === 'ditolak' ? { rejectionReason: clip(rejectionReason || 'Bukti transfer tidak sesuai.', 300) } : {}),
        updatedAt: serverTimestamp(),
      });

      if (decision === 'dikonfirmasi') {
        tx.update(invoiceRef, {
          status: 'lunas',
          updatedAt: serverTimestamp(),
        });
        if (enrData) {
          tx.update(enrollmentRef, {
            paidAmount: Math.min(enrData.price, enrData.paidAmount + payment.amount),
            paymentStatus: 'lunas',
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        tx.update(invoiceRef, {
          status: 'belum_bayar',
          updatedAt: serverTimestamp(),
        });
        if (enrData) {
          tx.update(enrollmentRef, {
            paymentStatus: 'belum_bayar',
            updatedAt: serverTimestamp(),
          });
        }
      }
    });

    for (const parentUid of (payment.parentUids || []).slice(0, 5)) {
      await createNotification({
        recipientUid: parentUid,
        title:
          decision === 'dikonfirmasi'
            ? `Pembayaran Dikonfirmasi: ${payment.invoiceNumber || ''}`
            : `Pembayaran Ditolak: ${payment.invoiceNumber || ''}`,
        message:
          decision === 'dikonfirmasi'
            ? `Tagihan ${payment.studentName} telah dinyatakan LUNAS oleh Owner.`
            : `Bukti bayar ${payment.studentName} ditolak. Alasan: ${rejectionReason || 'Perlu unggah ulang bukti valid.'}`,
        type: 'pembayaran',
        relatedId: payment.id,
        relatedCollection: 'payments',
      });
    }

    await writeAuditLog(
      actor,
      decision === 'dikonfirmasi' ? 'KONFIRMASI_PEMBAYARAN' : 'TOLAK_PEMBAYARAN',
      'payments',
      `${decision === 'dikonfirmasi' ? 'Mengonfirmasi' : 'Menolak'} pembayaran ${payment.invoiceNumber || payment.id} untuk ${payment.studentName}.`,
      payment.id
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payments/${payment.id}`);
  }
}

/**
 * Menyinkronkan array `parentUids` / `teacherUids` ke dokumen operasional siswa terkait
 * agar Security Rules untuk Guru & Orang Tua selalu akurat secara real-time.
 */
export async function syncStudentAccessUids(
  studentId: string,
  parentUids: string[],
  teacherUids: string[]
): Promise<void> {
  const cleanParents = Array.from(new Set(parentUids.filter(Boolean))).slice(0, 5);
  const cleanTeachers = Array.from(new Set(teacherUids.filter(Boolean))).slice(0, 10);

  const studentRef = doc(db, 'students', studentId);
  const batch = writeBatch(db);
  batch.update(studentRef, {
    parentUids: cleanParents,
    teacherUids: cleanTeachers,
    updatedAt: serverTimestamp(),
  });

  const scopedCollections: Array<{ name: string; hasTeachers: boolean }> = [
    { name: 'enrollments', hasTeachers: true },
    { name: 'attendance', hasTeachers: true },
    { name: 'schedules', hasTeachers: true },
    { name: 'learning_reports', hasTeachers: true },
    { name: 'invoices', hasTeachers: false },
    { name: 'payments', hasTeachers: false },
  ];

  for (const col of scopedCollections) {
    const snap = await getDocs(
      query(collection(db, col.name), where('studentId', '==', studentId), limit(100))
    );
    snap.forEach((d) => {
      batch.update(d.ref, {
        parentUids: cleanParents,
        ...(col.hasTeachers ? { teacherUids: cleanTeachers } : {}),
        updatedAt: serverTimestamp(),
      });
    });
  }

  await batch.commit();
}

/**
 * Menyimpan laporan perkembangan siswa + notifikasi real-time ke Orang Tua.
 */
export async function createLearningReportWithNotify(
  actor: ActorInfo,
  params: {
    student: Student;
    subject: string;
    sessionDate: string;
    topic: string;
    score: number;
    comprehension: ComprehensionLevel;
    strengths?: string;
    improvements?: string;
    homework?: string;
  }
): Promise<string> {
  const reportId = createSafeId('rep');
  try {
    await setDoc(doc(db, 'learning_reports', reportId), {
      studentId: params.student.id,
      studentName: clip(params.student.fullName, 120),
      teacherUid: actor.uid,
      teacherName: clip(actor.displayName, 120),
      subject: clip(params.subject, 80),
      sessionDate: params.sessionDate,
      topic: clip(params.topic, 200),
      score: Math.max(0, Math.min(100, Number(params.score) || 0)),
      comprehension: params.comprehension,
      strengths: clip(params.strengths, 800),
      improvements: clip(params.improvements, 800),
      homework: clip(params.homework, 500),
      parentUids: (params.student.parentUids || []).slice(0, 5),
      teacherUids: (params.student.teacherUids || []).slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const parentUid of (params.student.parentUids || []).slice(0, 5)) {
      await createNotification({
        recipientUid: parentUid,
        title: `Laporan Perkembangan Baru: ${params.student.fullName}`,
        message: `${params.subject} — "${params.topic}" (Nilai ${params.score}). Silakan tinjau catatan guru.`,
        type: 'evaluasi',
        relatedId: reportId,
        relatedCollection: 'learning_reports',
      });
    }

    await writeAuditLog(
      actor,
      'INPUT_EVALUASI',
      'learning_reports',
      `Mengisi evaluasi ${params.subject} untuk ${params.student.fullName} (Nilai ${params.score}).`,
      reportId
    );
    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'learning_reports');
  }
}

export async function createScheduleRecord(
  actor: ActorInfo,
  params: {
    student: Student;
    teacherUid?: string;
    teacherName: string;
    subject: string;
    dayOfWeek: ScheduleDay;
    startTime: string;
    endTime: string;
    room?: string;
  }
): Promise<string> {
  const id = createSafeId('sch');
  try {
    await setDoc(doc(db, 'schedules', id), {
      studentId: params.student.id,
      studentName: clip(params.student.fullName, 120),
      ...(params.teacherUid ? { teacherUid: clip(params.teacherUid, 128) } : {}),
      teacherName: clip(params.teacherName, 120),
      subject: clip(params.subject, 80),
      dayOfWeek: params.dayOfWeek,
      startTime: clip(params.startTime, 10),
      endTime: clip(params.endTime, 10),
      room: clip(params.room || 'Ruang 1', 80),
      status: 'aktif',
      parentUids: (params.student.parentUids || []).slice(0, 5),
      teacherUids: (params.student.teacherUids || []).slice(0, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(
      actor,
      'TAMBAH_JADWAL',
      'schedules',
      `Menambahkan jadwal ${params.subject} untuk ${params.student.fullName} (${params.dayOfWeek}, ${params.startTime}–${params.endTime}).`,
      id
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'schedules');
  }
}

export async function createMaterialRecord(
  actor: ActorInfo,
  params: {
    title: string;
    description?: string;
    subject: string;
    grade?: string;
    fileUrl?: string;
    storagePath?: string;
    fileName?: string;
    fileSize?: number;
    fileType?: string;
    visibility: MaterialVisibility;
    parentUids: string[];
  }
): Promise<string> {
  const id = createSafeId('mat');
  try {
    await setDoc(doc(db, 'learning_materials', id), {
      title: clip(params.title, 160),
      description: clip(params.description, 1000),
      subject: clip(params.subject, 80),
      grade: clip(params.grade, 40),
      ...(params.fileUrl ? { fileUrl: clip(params.fileUrl, 800) } : {}),
      ...(params.storagePath ? { storagePath: clip(params.storagePath, 400) } : {}),
      ...(params.fileName ? { fileName: clip(params.fileName, 200) } : {}),
      ...(typeof params.fileSize === 'number' ? { fileSize: params.fileSize } : {}),
      ...(params.fileType ? { fileType: clip(params.fileType, 100) } : {}),
      uploaderUid: actor.uid,
      uploaderName: clip(actor.displayName, 120),
      visibility: params.visibility,
      parentUids: params.parentUids.slice(0, 20),
      status: 'aktif',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await writeAuditLog(
      actor,
      'UNGGAH_MATERI',
      'learning_materials',
      `Mengunggah materi "${params.title}" (${params.subject}).`,
      id
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'learning_materials');
  }
}

export async function registerAllowedEmail(
  actor: ActorInfo,
  params: {
    email: string;
    displayName: string;
    role: AllowedEmailRole;
    phone?: string;
    notes?: string;
    linkedTeacherId?: string;
    linkedParentId?: string;
  }
): Promise<string> {
  if (actor.role !== 'owner') {
    throw new Error('Hanya akun Owner utama yang dapat mendaftarkan email pengguna.');
  }
  const emailLower = normalizeEmail(params.email);
  if (!isValidEmailFormat(emailLower)) {
    throw new Error('Format email tidak valid. Gunakan email aktif yang benar.');
  }
  if (emailLower === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase()) {
    throw new Error('Email Owner utama sudah terlindungi dan tidak dapat didaftarkan ulang sebagai Guru/Wali.');
  }
  if (params.role !== 'guru' && params.role !== 'orang_tua') {
    throw new Error('Peran yang diperbolehkan hanya Guru atau Orang Tua.');
  }

  const ref = doc(db, 'allowed_emails', emailLower);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error('Email ini sudah terdaftar di daftar akses. Gunakan tombol Atur Akses untuk mengubah peran atau statusnya.');
    }

    await setDoc(ref, {
      email: emailLower,
      displayName: clip(params.displayName.trim() || emailLower.split('@')[0], 120),
      role: params.role,
      status: 'aktif',
      ...(params.phone?.trim() ? { phone: clip(params.phone.trim(), 32) } : {}),
      ...(params.notes?.trim() ? { notes: clip(params.notes.trim(), 300) } : {}),
      ...(params.role === 'guru' && params.linkedTeacherId ? { linkedTeacherId: clip(params.linkedTeacherId, 128) } : {}),
      ...(params.role === 'orang_tua' && params.linkedParentId ? { linkedParentId: clip(params.linkedParentId, 128) } : {}),
      accessResetCount: 0,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await writeAuditLog(
      actor,
      'DAFTARKAN_EMAIL',
      'allowed_emails',
      `Mendaftarkan email ${emailLower} (${params.displayName}) sebagai ${params.role === 'guru' ? 'Guru' : 'Orang Tua'}.`,
      emailLower.slice(0, 128)
    );
    return emailLower;
  } catch (error) {
    if (error instanceof Error && (error.message.includes('sudah terdaftar') || error.message.includes('Hanya akun Owner'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `allowed_emails/${emailLower}`);
  }
}

export async function updateAllowedEmailRoleAndStatus(
  actor: ActorInfo,
  entry: AllowedEmailEntry,
  updates: {
    displayName?: string;
    role: AllowedEmailRole;
    status: 'aktif' | 'nonaktif';
    phone?: string;
    notes?: string;
    linkedTeacherId?: string;
    linkedParentId?: string;
  }
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('Hanya akun Owner utama yang dapat mengubah hak akses pengguna.');
  }
  if (entry.email === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase()) {
    throw new Error('Akun Owner utama tidak dapat diubah atau dinonaktifkan.');
  }
  if (updates.role !== 'guru' && updates.role !== 'orang_tua') {
    throw new Error('Peran yang diperbolehkan hanya Guru atau Orang Tua.');
  }

  const emailRef = doc(db, 'allowed_emails', entry.id);
  try {
    const batch = writeBatch(db);
    const nextTeacherId = updates.role === 'guru' ? (updates.linkedTeacherId || '') : '';
    const nextParentId = updates.role === 'orang_tua' ? (updates.linkedParentId || '') : '';

    batch.update(emailRef, {
      displayName: clip((updates.displayName ?? entry.displayName).trim() || entry.email.split('@')[0], 120),
      role: updates.role,
      status: updates.status,
      phone: clip((updates.phone ?? entry.phone ?? '').trim(), 32),
      notes: clip((updates.notes ?? entry.notes ?? '').trim(), 300),
      linkedTeacherId: nextTeacherId,
      linkedParentId: nextParentId,
      updatedAt: serverTimestamp(),
    });

    if (entry.linkedUid && entry.linkedUid !== actor.uid) {
      const userRef = doc(db, 'users', entry.linkedUid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        batch.update(userRef, {
          role: updates.role,
          status: updates.status,
          teacherId: nextTeacherId,
          parentId: nextParentId,
          updatedAt: serverTimestamp(),
        });
      }

      if (updates.role === 'guru' && nextTeacherId) {
        batch.update(doc(db, 'teachers', nextTeacherId), {
          teacherUid: entry.linkedUid,
          updatedAt: serverTimestamp(),
        });
      }
      if (updates.role === 'orang_tua' && nextParentId) {
        batch.update(doc(db, 'parents', nextParentId), {
          parentUid: entry.linkedUid,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    if (entry.linkedUid && entry.linkedUid !== actor.uid) {
      if (updates.role === 'guru' && nextTeacherId) {
        const linkSnap = await getDocs(
          query(collection(db, 'teacher_students'), where('teacherId', '==', nextTeacherId), limit(50))
        );
        for (const linkDoc of linkSnap.docs) {
          const data = linkDoc.data();
          await updateDoc(linkDoc.ref, { teacherUid: entry.linkedUid });
          const stuSnap = await getDoc(doc(db, 'students', data.studentId));
          if (stuSnap.exists()) {
            const s = stuSnap.data() as Student;
            await syncStudentAccessUids(data.studentId, s.parentUids || [], [
              ...(s.teacherUids || []),
              entry.linkedUid,
            ]);
          }
        }
      }
      if (updates.role === 'orang_tua' && nextParentId) {
        const linkSnap = await getDocs(
          query(collection(db, 'student_parents'), where('parentId', '==', nextParentId), limit(50))
        );
        for (const linkDoc of linkSnap.docs) {
          const data = linkDoc.data();
          await updateDoc(linkDoc.ref, { parentUid: entry.linkedUid });
          const stuSnap = await getDoc(doc(db, 'students', data.studentId));
          if (stuSnap.exists()) {
            const s = stuSnap.data() as Student;
            await syncStudentAccessUids(
              data.studentId,
              [...(s.parentUids || []), entry.linkedUid],
              s.teacherUids || []
            );
          }
        }
      }
    }

    await writeAuditLog(
      actor,
      'UBAH_AKSES_EMAIL',
      'allowed_emails',
      `Memperbarui akses ${entry.email} menjadi ${updates.role === 'guru' ? 'Guru' : 'Orang Tua'} (${updates.status}).`,
      entry.id.slice(0, 128)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `allowed_emails/${entry.id}`);
  }
}

export async function resetUserAccessByOwner(
  actor: ActorInfo,
  entry: AllowedEmailEntry
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('Hanya akun Owner utama yang dapat mengatur ulang akses.');
  }
  if (entry.email === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase()) {
    throw new Error('Akses akun Owner utama tidak dapat direset dari menu ini.');
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'allowed_emails', entry.id), {
      linkedUid: deleteField(),
      accessResetCount: increment(1),
      passwordResetRequestedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (entry.linkedUid && entry.linkedUid !== actor.uid) {
      const userRef = doc(db, 'users', entry.linkedUid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        batch.delete(userRef);
      }
    }

    await batch.commit();

    await writeAuditLog(
      actor,
      'RESET_AKSES_EMAIL',
      'allowed_emails',
      `Mengatur ulang tautan akses untuk ${entry.email}. Pengguna perlu masuk dan memverifikasi ulang saat login berikutnya.`,
      entry.id.slice(0, 128)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `allowed_emails/${entry.id}`);
  }
}

export async function deleteAllowedEmailAndAccess(
  actor: ActorInfo,
  entry: AllowedEmailEntry
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('Hanya akun Owner utama yang dapat menghapus akses pengguna.');
  }
  if (entry.email === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase()) {
    throw new Error('Akun Owner utama tidak dapat dihapus.');
  }

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'allowed_emails', entry.id));

    if (entry.linkedUid && entry.linkedUid !== actor.uid) {
      const userRef = doc(db, 'users', entry.linkedUid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        batch.delete(userRef);
      }
    }

    await batch.commit();

    await writeAuditLog(
      actor,
      'HAPUS_AKSES_EMAIL',
      'allowed_emails',
      `Menghapus email ${entry.email} (${entry.displayName}) beserta izin masuknya dari sistem.`,
      entry.id.slice(0, 128)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `allowed_emails/${entry.id}`);
  }
}

export async function sendUserPasswordReset(
  actor: ActorInfo,
  email: string,
  allowedEmailDocId?: string
): Promise<void> {
  const emailLower = normalizeEmail(email);
  if (!isValidEmailFormat(emailLower)) {
    throw new Error('Format email tidak valid.');
  }

  try {
    await sendPasswordResetEmail(auth, emailLower);
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        'Metode Email/Password belum diaktifkan di Firebase Authentication Console. Aktifkan terlebih dahulu agar tautan reset kata sandi dapat dikirim.'
      );
    }
    if (code === 'auth/user-not-found') {
      throw new Error(
        'Email ini belum memiliki kata sandi di Firebase Auth (pengguna biasanya masuk dengan akun Google atau belum pernah login).'
      );
    }
    if (code === 'auth/too-many-requests') {
      throw new Error('Terlalu banyak permintaan reset kata sandi. Silakan tunggu beberapa menit.');
    }
    throw new Error('Gagal mengirim tautan reset kata sandi. Pastikan email valid dan Email/Password aktif di Firebase Console.');
  }

  if (allowedEmailDocId) {
    try {
      await updateDoc(doc(db, 'allowed_emails', allowedEmailDocId), {
        passwordResetRequestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal if doc doesn't exist
    }
  }

  await writeAuditLog(
    actor,
    'KIRIM_RESET_SANDI',
    'allowed_emails',
    `Mengirim email tautan reset kata sandi ke ${emailLower}.`,
    emailLower.slice(0, 128)
  );
}

export async function deleteUserAccountByOwner(
  actor: ActorInfo,
  targetUser: UserProfile
): Promise<void> {
  if (actor.role !== 'owner') {
    throw new Error('Hanya akun Owner utama yang dapat menghapus akun pengguna.');
  }
  const emailLower = normalizeEmail(targetUser.email);
  if (
    targetUser.uid === actor.uid ||
    emailLower === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase()
  ) {
    throw new Error('Akun Owner utama tidak dapat dihapus.');
  }
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', targetUser.uid));
    if (isValidEmailFormat(emailLower)) {
      const allowRef = doc(db, 'allowed_emails', emailLower);
      const allowSnap = await getDoc(allowRef);
      if (allowSnap.exists()) {
        batch.delete(allowRef);
      }
    }
    await batch.commit();
    await writeAuditLog(
      actor,
      'HAPUS_AKUN_PENGGUNA',
      'users',
      `Menghapus akun ${targetUser.displayName} (${targetUser.email}) beserta akses masuknya.`,
      targetUser.uid
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${targetUser.uid}`);
  }
}

export async function updateUserRoleByOwner(
  actor: ActorInfo,
  targetUser: UserProfile,
  updates: {
    role: UserRole;
    status: 'aktif' | 'nonaktif';
    teacherId?: string;
    parentId?: string;
  }
): Promise<void> {
  const emailLower = normalizeEmail(targetUser.email);
  const isTargetPrimaryOwner = emailLower === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase();

  if (isTargetPrimaryOwner) {
    throw new Error('Peran dan status akun Owner utama bersifat tetap dan tidak dapat diubah.');
  }
  if (updates.role === 'owner') {
    throw new Error('Akun Owner hanya satu (Owner utama) dan tidak dapat diberikan kepada pengguna lain.');
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      role: updates.role,
      status: updates.status,
      teacherId: updates.role === 'guru' ? updates.teacherId || '' : '',
      parentId: updates.role === 'orang_tua' ? updates.parentId || '' : '',
      updatedAt: serverTimestamp(),
    });

    // Sinkronkan juga ke koleksi allowed_emails bila peran guru / orang_tua
    if (isValidEmailFormat(emailLower) && (updates.role === 'guru' || updates.role === 'orang_tua')) {
      const allowRef = doc(db, 'allowed_emails', emailLower);
      const allowSnap = await getDoc(allowRef);
      if (allowSnap.exists()) {
        batch.update(allowRef, {
          role: updates.role,
          status: updates.status,
          linkedUid: targetUser.uid,
          linkedTeacherId: updates.role === 'guru' ? updates.teacherId || '' : '',
          linkedParentId: updates.role === 'orang_tua' ? updates.parentId || '' : '',
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (updates.role === 'guru' && updates.teacherId) {
      batch.update(doc(db, 'teachers', updates.teacherId), {
        teacherUid: targetUser.uid,
        updatedAt: serverTimestamp(),
      });
    }
    if (updates.role === 'orang_tua' && updates.parentId) {
      batch.update(doc(db, 'parents', updates.parentId), {
        parentUid: targetUser.uid,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    // Update link docs & student access arrays if linked
    if (updates.role === 'guru' && updates.teacherId) {
      const linkSnap = await getDocs(
        query(collection(db, 'teacher_students'), where('teacherId', '==', updates.teacherId), limit(50))
      );
      for (const linkDoc of linkSnap.docs) {
        const data = linkDoc.data();
        await updateDoc(linkDoc.ref, { teacherUid: targetUser.uid });
        const stuSnap = await getDoc(doc(db, 'students', data.studentId));
        if (stuSnap.exists()) {
          const s = stuSnap.data() as Student;
          await syncStudentAccessUids(data.studentId, s.parentUids || [], [
            ...(s.teacherUids || []),
            targetUser.uid,
          ]);
        }
      }
    }

    if (updates.role === 'orang_tua' && updates.parentId) {
      const linkSnap = await getDocs(
        query(collection(db, 'student_parents'), where('parentId', '==', updates.parentId), limit(50))
      );
      for (const linkDoc of linkSnap.docs) {
        const data = linkDoc.data();
        await updateDoc(linkDoc.ref, { parentUid: targetUser.uid });
        const stuSnap = await getDoc(doc(db, 'students', data.studentId));
        if (stuSnap.exists()) {
          const s = stuSnap.data() as Student;
          await syncStudentAccessUids(
            data.studentId,
            [...(s.parentUids || []), targetUser.uid],
            s.teacherUids || []
          );
        }
      }
    }

    await writeAuditLog(
      actor,
      'UBAH_HAK_AKSES',
      'users',
      `Mengubah peran ${targetUser.displayName} (${targetUser.email}) menjadi ${updates.role} (${updates.status}).`,
      targetUser.uid
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

/**
 * Inisialisasi awal data contoh nyata ke Firestore (hanya 1x atas klik eksplisit Owner, <= 10 dokumen).
 */
export async function seedStarterDataOnce(actor: ActorInfo): Promise<boolean> {
  const sentinelRef = doc(db, 'meta', 'seed_status');
  const sentinelSnap = await getDoc(sentinelRef);
  if (sentinelSnap.exists()) {
    return false;
  }

  const batch = writeBatch(db);
  const pkg1Id = 'pkg_mat_8';
  const pkg2Id = 'pkg_eng_12';
  const stu1Id = 'stu_nadia';
  const stu2Id = 'stu_raka';
  const tea1Id = 'tea_budi';
  const par1Id = 'par_siti';
  const enr1Id = 'enr_nadia_mat';
  const inv1Id = 'inv_nadia_001';

  batch.set(doc(db, 'packages', pkg1Id), {
    name: 'Paket Reguler Matematika 8 Pertemuan',
    subject: 'Matematika',
    level: 'SMP',
    totalSessions: 8,
    price: 320000,
    durationMinutes: 90,
    description: 'Pendampingan intensif konsep aljabar, geometri, dan latihan soal ujian.',
    status: 'aktif',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'packages', pkg2Id), {
    name: 'Paket Bahasa Inggris Intensif 12 Pertemuan',
    subject: 'Bahasa Inggris',
    level: 'SD / SMP',
    totalSessions: 12,
    price: 480000,
    durationMinutes: 60,
    description: 'Fokus grammar dasar, kosakata tematik, reading, dan percakapan aktif.',
    status: 'aktif',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'students', stu1Id), {
    studentCode: 'RZ-2601',
    fullName: 'Nadia Putri Azzahra',
    grade: 'Kelas 8 SMP',
    school: 'SMP Negeri 2',
    phone: '081234567801',
    address: 'Jl. Melati No. 14',
    status: 'aktif',
    notes: 'Suka belajar visual menggunakan diagram.',
    parentUids: [],
    teacherUids: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'students', stu2Id), {
    studentCode: 'RZ-2602',
    fullName: 'Raka Pratama Wijaya',
    grade: 'Kelas 5 SD',
    school: 'SD Harapan Bangsa',
    phone: '081234567802',
    address: 'Jl. Kenanga No. 8',
    status: 'aktif',
    notes: 'Perlu penguatan pada soal cerita pecahan.',
    parentUids: [],
    teacherUids: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'teachers', tea1Id), {
    fullName: 'Budi Santoso, S.Pd.',
    email: 'budi.pengajar@example.com',
    phone: '081298760011',
    subjects: ['Matematika', 'IPA / Fisika'],
    education: 'S1 Pendidikan Matematika',
    status: 'aktif',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'parents', par1Id), {
    fullName: 'Siti Rahmawati',
    email: 'siti.wali@example.com',
    phone: '081355550022',
    address: 'Jl. Melati No. 14',
    relation: 'Ibu',
    status: 'aktif',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'enrollments', enr1Id), {
    studentId: stu1Id,
    studentName: 'Nadia Putri Azzahra',
    packageId: pkg1Id,
    packageName: 'Paket Reguler Matematika 8 Pertemuan',
    subject: 'Matematika',
    totalSessions: 8,
    usedSessions: 0,
    remainingSessions: 8,
    price: 320000,
    paidAmount: 0,
    paymentStatus: 'belum_bayar',
    status: 'aktif',
    parentUids: [],
    teacherUids: [],
    startDate: todayIso(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'invoices', inv1Id), {
    invoiceNumber: 'INV-202612-0101',
    enrollmentId: enr1Id,
    studentId: stu1Id,
    studentName: 'Nadia Putri Azzahra',
    packageName: 'Paket Reguler Matematika 8 Pertemuan',
    amount: 320000,
    dueDate: addDaysIso(7),
    status: 'belum_bayar',
    notes: 'Tagihan perdana Paket Reguler Matematika 8 Pertemuan.',
    parentUids: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(sentinelRef, {
    seededBy: actor.uid,
    seededAt: serverTimestamp(),
  });

  batch.set(doc(db, 'audit_logs', createSafeId('log')), {
    actorUid: actor.uid,
    actorName: clip(actor.displayName, 120),
    actorRole: actor.role,
    action: 'INISIALISASI_DATA',
    entityType: 'meta',
    entityId: 'seed_status',
    summary: 'Menginisialisasi data awal nyata RZ Bimbel ke Firestore (8 dokumen).',
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return true;
}

export const BACKUP_COLLECTIONS = [
  'students',
  'parents',
  'teachers',
  'student_parents',
  'teacher_students',
  'packages',
  'enrollments',
  'attendance',
  'schedules',
  'learning_reports',
  'learning_materials',
  'invoices',
  'payments',
  'notifications',
  'audit_logs',
] as const;

export async function exportFullBackup(): Promise<Record<string, unknown>> {
  const result: Record<string, unknown[]> = {};
  for (const colName of BACKUP_COLLECTIONS) {
    const snap = await getDocs(query(collection(db, colName), limit(250)));
    result[colName] = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    }));
  }
  return {
    app: 'RZ Bimbel',
    exportedAt: new Date().toISOString(),
    collections: result,
  };
}

export async function restoreBackupJson(
  actor: ActorInfo,
  payload: { collections?: Record<string, Array<Record<string, unknown>>> }
): Promise<number> {
  if (!payload.collections || typeof payload.collections !== 'object') {
    throw new Error('Format file cadangan JSON tidak valid (missing collections).');
  }
  let count = 0;
  for (const colName of BACKUP_COLLECTIONS) {
    if (colName === 'audit_logs') continue;
    const docs = payload.collections[colName];
    if (!Array.isArray(docs)) continue;

    for (const rawDoc of docs.slice(0, 100)) {
      const id = String(rawDoc.id || createSafeId('rst')).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      if (!id) continue;
      const clean: Record<string, unknown> = { ...rawDoc };
      delete clean.id;
      clean.createdAt = serverTimestamp();
      if (colName !== 'student_parents' && colName !== 'teacher_students' && colName !== 'notifications') {
        clean.updatedAt = serverTimestamp();
      }
      await setDoc(doc(db, colName, id), clean, { merge: false });
      count += 1;
    }
  }

  await writeAuditLog(
    actor,
    'PULIHKAN_CADANGAN',
    'meta',
    `Memulihkan ${count} dokumen dari file cadangan JSON ke Firestore.`
  );
  return count;
}

/**
 * Menghapus seluruh data operasional Cloud Firestore (15 koleksi + meta/seed_status),
 * opsional menghapus akun pengguna non-owner (selain akun Owner aktif), serta mereset pengaturan lokal.
 */
export async function clearAllBimbelData(
  actor: ActorInfo,
  options?: {
    deleteOtherUsers?: boolean;
    clearLocalSettings?: boolean;
    onProgress?: (collectionName: string, totalDeletedSoFar: number) => void;
  }
): Promise<{ totalDeleted: number; perCollection: Record<string, number> }> {
  const { clearBillingSettings } = await import('./billingSettings');
  const perCollection: Record<string, number> = {};
  let totalDeleted = 0;

  try {
    for (const colName of BACKUP_COLLECTIONS) {
      let colDeleted = 0;
      while (true) {
        const snap = await getDocs(query(collection(db, colName), limit(300)));
        if (snap.empty) break;
        const batch = writeBatch(db);
        for (const d of snap.docs) {
          batch.delete(d.ref);
        }
        await batch.commit();
        colDeleted += snap.size;
        totalDeleted += snap.size;
        options?.onProgress?.(colName, totalDeleted);
        if (snap.size < 300) break;
      }
      perCollection[colName] = colDeleted;
    }

    // Hapus penanda seed awal agar database benar-benar bersih
    try {
      const seedRef = doc(db, 'meta', 'seed_status');
      const seedSnap = await getDoc(seedRef);
      if (seedSnap.exists()) {
        const batch = writeBatch(db);
        batch.delete(seedRef);
        await batch.commit();
        totalDeleted += 1;
        perCollection.meta = 1;
      }
    } catch {
      // Abaikan jika meta/seed_status tidak ada
    }

    // Opsional: hapus akun user selain akun Owner yang sedang masuk
    if (options?.deleteOtherUsers) {
      let usersDeleted = 0;
      const usersSnap = await getDocs(query(collection(db, 'users'), limit(300)));
      const otherDocs = usersSnap.docs.filter((d) => d.id !== actor.uid);
      if (otherDocs.length > 0) {
        const batch = writeBatch(db);
        for (const d of otherDocs) {
          batch.delete(d.ref);
        }
        await batch.commit();
        usersDeleted = otherDocs.length;
        totalDeleted += usersDeleted;
        options?.onProgress?.('users', totalDeleted);
      }
      perCollection.users = usersDeleted;
    }

    if (options?.clearLocalSettings !== false) {
      clearBillingSettings();
    }

    return { totalDeleted, perCollection };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'all_collections');
  }
}

