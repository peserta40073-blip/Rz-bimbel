import { useEffect, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
  type Query,
  type DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AllowedEmailEntry,
  AttendanceRecord,
  AuditLogItem,
  Enrollment,
  InvoiceRecord,
  LearningMaterial,
  LearningReport,
  NotificationItem,
  ParentProfile,
  PaymentRecord,
  ScheduleRecord,
  Student,
  StudentParentLink,
  StudyPackage,
  TeacherProfile,
  TeacherStudentLink,
  UserProfile,
} from '../types/models';

export interface BimbelDataState {
  loading: boolean;
  allowedEmails: AllowedEmailEntry[];
  users: UserProfile[];
  students: Student[];
  parents: ParentProfile[];
  teachers: TeacherProfile[];
  studentParents: StudentParentLink[];
  teacherStudents: TeacherStudentLink[];
  packages: StudyPackage[];
  enrollments: Enrollment[];
  attendance: AttendanceRecord[];
  schedules: ScheduleRecord[];
  reports: LearningReport[];
  materials: LearningMaterial[];
  invoices: InvoiceRecord[];
  payments: PaymentRecord[];
  notifications: NotificationItem[];
  auditLogs: AuditLogItem[];
}

function mapDocs<T>(docs: Array<{ id: string; data: () => DocumentData }>): T[] {
  return docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
}

function sortByCreatedDesc<T extends { createdAt?: { toMillis?: () => number } | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const am = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const bm = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    return bm - am;
  });
}

/**
 * Langganan Firestore real-time berbasis peran (RBAC) yang patuh pada Security Rules & kuota baca.
 */
export function useBimbelData(profile: UserProfile | null, authReady: boolean): BimbelDataState {
  const uid = profile?.uid;
  const role = profile?.role;
  const status = profile?.status;

  const [state, setState] = useState<BimbelDataState>({
    loading: true,
    allowedEmails: [],
    users: [],
    students: [],
    parents: [],
    teachers: [],
    studentParents: [],
    teacherStudents: [],
    packages: [],
    enrollments: [],
    attendance: [],
    schedules: [],
    reports: [],
    materials: [],
    invoices: [],
    payments: [],
    notifications: [],
    auditLogs: [],
  });

  useEffect(() => {
    if (!authReady || !uid || !role || role === 'pending' || status !== 'aktif') {
      setState((prev) => ({ ...prev, loading: false }));
      return;
    }

    const unsubs: Array<() => void> = [];
    const pendingKeys = new Set<string>();
    let settled = false;

    const finishLoading = (key: string) => {
      pendingKeys.delete(key);
      if (pendingKeys.size === 0 && !settled) {
        settled = true;
        setState((prev) => ({ ...prev, loading: false }));
      }
    };

    const subscribe = <T extends { id: string; createdAt?: { toMillis?: () => number } | null }>(
      key: keyof BimbelDataState,
      q: Query<DocumentData>,
      pathLabel: string,
      transform?: (items: T[]) => T[]
    ) => {
      pendingKeys.add(key);
      const unsub = onSnapshot(
        q,
        (snap) => {
          const raw = mapDocs<T>(snap.docs);
          const sorted = sortByCreatedDesc(transform ? transform(raw) : raw);
          setState((prev) => ({ ...prev, [key]: sorted }));
          finishLoading(key);
        },
        (error) => {
          console.error(`Snapshot error (${pathLabel}):`, error);
          finishLoading(key);
          if (error.message && !error.message.includes('Missing or insufficient permissions')) {
            handleFirestoreError(error, OperationType.LIST, pathLabel);
          }
        }
      );
      unsubs.push(unsub);
    };

    // Catalog packages (semua role aktif dapat melihat)
    subscribe<StudyPackage>(
      'packages',
      query(collection(db, 'packages'), where('status', 'in', ['aktif', 'nonaktif']), limit(60)),
      'packages'
    );

    if (role === 'owner') {
      subscribe<AllowedEmailEntry>(
        'allowedEmails',
        query(collection(db, 'allowed_emails'), limit(200)),
        'allowed_emails'
      );
      subscribe<UserProfile>('users', query(collection(db, 'users'), limit(120)), 'users');
      subscribe<Student>('students', query(collection(db, 'students'), limit(150)), 'students');
      subscribe<ParentProfile>('parents', query(collection(db, 'parents'), limit(150)), 'parents');
      subscribe<TeacherProfile>('teachers', query(collection(db, 'teachers'), limit(100)), 'teachers');
      subscribe<StudentParentLink>(
        'studentParents',
        query(collection(db, 'student_parents'), limit(200)),
        'student_parents'
      );
      subscribe<TeacherStudentLink>(
        'teacherStudents',
        query(collection(db, 'teacher_students'), limit(200)),
        'teacher_students'
      );
      subscribe<Enrollment>('enrollments', query(collection(db, 'enrollments'), limit(150)), 'enrollments');
      subscribe<AttendanceRecord>('attendance', query(collection(db, 'attendance'), limit(150)), 'attendance');
      subscribe<ScheduleRecord>('schedules', query(collection(db, 'schedules'), limit(150)), 'schedules');
      subscribe<LearningReport>('reports', query(collection(db, 'learning_reports'), limit(150)), 'learning_reports');
      subscribe<LearningMaterial>(
        'materials',
        query(collection(db, 'learning_materials'), limit(120)),
        'learning_materials'
      );
      subscribe<InvoiceRecord>('invoices', query(collection(db, 'invoices'), limit(150)), 'invoices');
      subscribe<PaymentRecord>('payments', query(collection(db, 'payments'), limit(150)), 'payments');
      subscribe<NotificationItem>(
        'notifications',
        query(collection(db, 'notifications'), limit(80)),
        'notifications'
      );
      subscribe<AuditLogItem>('auditLogs', query(collection(db, 'audit_logs'), limit(120)), 'audit_logs');
    } else if (role === 'guru') {
      subscribe<Student>(
        'students',
        query(collection(db, 'students'), where('teacherUids', 'array-contains', uid), limit(100)),
        'students'
      );
      subscribe<TeacherProfile>(
        'teachers',
        query(collection(db, 'teachers'), where('teacherUid', '==', uid), limit(5)),
        'teachers'
      );
      subscribe<TeacherStudentLink>(
        'teacherStudents',
        query(collection(db, 'teacher_students'), where('teacherUid', '==', uid), limit(100)),
        'teacher_students'
      );
      subscribe<Enrollment>(
        'enrollments',
        query(collection(db, 'enrollments'), where('teacherUids', 'array-contains', uid), limit(100)),
        'enrollments'
      );
      subscribe<AttendanceRecord>(
        'attendance',
        query(collection(db, 'attendance'), where('teacherUids', 'array-contains', uid), limit(120)),
        'attendance'
      );
      subscribe<ScheduleRecord>(
        'schedules',
        query(collection(db, 'schedules'), where('teacherUids', 'array-contains', uid), limit(100)),
        'schedules'
      );
      subscribe<LearningReport>(
        'reports',
        query(collection(db, 'learning_reports'), where('teacherUids', 'array-contains', uid), limit(120)),
        'learning_reports'
      );
      subscribe<LearningMaterial>(
        'materials',
        query(collection(db, 'learning_materials'), where('visibility', 'in', ['semua', 'guru']), limit(100)),
        'learning_materials'
      );
      subscribe<NotificationItem>(
        'notifications',
        query(collection(db, 'notifications'), where('recipientUid', '==', uid), limit(50)),
        'notifications'
      );
    } else if (role === 'orang_tua') {
      subscribe<Student>(
        'students',
        query(collection(db, 'students'), where('parentUids', 'array-contains', uid), limit(20)),
        'students'
      );
      subscribe<ParentProfile>(
        'parents',
        query(collection(db, 'parents'), where('parentUid', '==', uid), limit(5)),
        'parents'
      );
      subscribe<StudentParentLink>(
        'studentParents',
        query(collection(db, 'student_parents'), where('parentUid', '==', uid), limit(20)),
        'student_parents'
      );
      subscribe<Enrollment>(
        'enrollments',
        query(collection(db, 'enrollments'), where('parentUids', 'array-contains', uid), limit(40)),
        'enrollments'
      );
      subscribe<AttendanceRecord>(
        'attendance',
        query(collection(db, 'attendance'), where('parentUids', 'array-contains', uid), limit(100)),
        'attendance'
      );
      subscribe<ScheduleRecord>(
        'schedules',
        query(collection(db, 'schedules'), where('parentUids', 'array-contains', uid), limit(40)),
        'schedules'
      );
      subscribe<LearningReport>(
        'reports',
        query(collection(db, 'learning_reports'), where('parentUids', 'array-contains', uid), limit(100)),
        'learning_reports'
      );
      subscribe<InvoiceRecord>(
        'invoices',
        query(collection(db, 'invoices'), where('parentUids', 'array-contains', uid), limit(60)),
        'invoices'
      );
      subscribe<PaymentRecord>(
        'payments',
        query(collection(db, 'payments'), where('parentUids', 'array-contains', uid), limit(60)),
        'payments'
      );
      subscribe<NotificationItem>(
        'notifications',
        query(collection(db, 'notifications'), where('recipientUid', '==', uid), limit(50)),
        'notifications'
      );

      // Gabungkan materi umum ('semua') + materi khusus untuk anak orang tua ('tertentu')
      let publicMaterials: LearningMaterial[] = [];
      let privateMaterials: LearningMaterial[] = [];
      const mergeMaterials = () => {
        const map = new Map<string, LearningMaterial>();
        [...publicMaterials, ...privateMaterials].forEach((m) => map.set(m.id, m));
        setState((prev) => ({
          ...prev,
          materials: sortByCreatedDesc(Array.from(map.values())),
        }));
      };
      pendingKeys.add('materials');
      unsubs.push(
        onSnapshot(
          query(collection(db, 'learning_materials'), where('visibility', '==', 'semua'), limit(60)),
          (snap) => {
            publicMaterials = mapDocs<LearningMaterial>(snap.docs);
            mergeMaterials();
            finishLoading('materials');
          },
          (err) => {
            console.error('Snapshot public materials error:', err);
            finishLoading('materials');
          }
        )
      );
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'learning_materials'),
            where('visibility', '==', 'tertentu'),
            where('parentUids', 'array-contains', uid),
            limit(40)
          ),
          (snap) => {
            privateMaterials = mapDocs<LearningMaterial>(snap.docs);
            mergeMaterials();
          },
          (err) => console.error('Snapshot private materials error:', err)
        )
      );
    }

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, role, status]);

  return state;
}
