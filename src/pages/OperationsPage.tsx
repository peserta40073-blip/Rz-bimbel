import React, { useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { formatReadableError } from '../lib/firebase';
import { exportToCsv, formatDate, todayIso } from '../lib/format';
import {
  createLearningReportWithNotify,
  createScheduleRecord,
  recordAttendanceWithPackageSync,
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
  ATTENDANCE_LABELS,
  COMPREHENSION_LABELS,
  SCHEDULE_DAYS,
  SUBJECT_OPTIONS,
  type AttendanceStatus,
  type ComprehensionLevel,
  type ScheduleDay,
} from '../types/models';

export function OperationsPage({ data }: { data: BimbelDataState }) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const canTeach = profile?.role === 'owner' || profile?.role === 'guru';
  const isOwner = profile?.role === 'owner';

  const [tab, setTab] = useState<'absensi' | 'evaluasi' | 'jadwal'>('absensi');
  const [attModal, setAttModal] = useState(false);
  const [repModal, setRepModal] = useState(false);
  const [schModal, setSchModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const [attForm, setAttForm] = useState({
    enrollmentId: '',
    subject: 'Matematika',
    sessionDate: todayIso(),
    status: 'hadir' as AttendanceStatus,
    topic: '',
    notes: '',
    deductsSession: true,
  });

  const [repForm, setRepForm] = useState({
    studentId: '',
    subject: 'Matematika',
    sessionDate: todayIso(),
    topic: '',
    score: 85,
    comprehension: 'baik' as ComprehensionLevel,
    strengths: '',
    improvements: '',
    homework: '',
  });

  const [schForm, setSchForm] = useState({
    studentId: '',
    teacherId: '',
    subject: 'Matematika',
    dayOfWeek: 'Senin' as ScheduleDay,
    startTime: '16:00',
    endTime: '17:30',
    room: 'Ruang 1',
  });

  const actor = profile
    ? { uid: profile.uid, displayName: profile.displayName, role: profile.role }
    : null;

  const activeEnrollments = data.enrollments.filter((e) => e.status === 'aktif' && e.remainingSessions > 0);

  const handleSaveAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const enrollment = data.enrollments.find((item) => item.id === attForm.enrollmentId);
    if (!enrollment) {
      showToast('Pilih paket siswa terlebih dahulu.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await recordAttendanceWithPackageSync(actor, {
        enrollment,
        subject: attForm.subject,
        sessionDate: attForm.sessionDate,
        status: attForm.status,
        topic: attForm.topic,
        notes: attForm.notes,
        deductsSession: attForm.deductsSession,
      });
      if (attForm.deductsSession && res.remainingSessions <= 2) {
        showToast(
          `Absensi tersimpan. Peringatan: sisa pertemuan ${enrollment.studentName} tinggal ${res.remainingSessions}x!`,
          'info'
        );
      } else {
        showToast(`Absensi tersimpan & tersinkron real-time. Sisa paket: ${res.remainingSessions} sesi.`);
      }
      setAttModal(false);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const student = data.students.find((s) => s.id === repForm.studentId);
    if (!student || !repForm.topic.trim()) {
      showToast('Pilih siswa dan isi topik pembelajaran.', 'error');
      return;
    }
    setSaving(true);
    try {
      await createLearningReportWithNotify(actor, {
        student,
        subject: repForm.subject,
        sessionDate: repForm.sessionDate,
        topic: repForm.topic,
        score: repForm.score,
        comprehension: repForm.comprehension,
        strengths: repForm.strengths,
        improvements: repForm.improvements,
        homework: repForm.homework,
      });
      showToast('Laporan perkembangan siswa berhasil disimpan dan dikirim ke Orang Tua.');
      setRepModal(false);
      setRepForm({
        studentId: '',
        subject: 'Matematika',
        sessionDate: todayIso(),
        topic: '',
        score: 85,
        comprehension: 'baik',
        strengths: '',
        improvements: '',
        homework: '',
      });
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor) return;
    const student = data.students.find((s) => s.id === schForm.studentId);
    const teacher = data.teachers.find((t) => t.id === schForm.teacherId);
    if (!student) {
      showToast('Pilih siswa terlebih dahulu.', 'error');
      return;
    }
    setSaving(true);
    try {
      await createScheduleRecord(actor, {
        student,
        teacherUid: teacher?.teacherUid,
        teacherName: teacher?.fullName || profile?.displayName || 'Guru RZ Bimbel',
        subject: schForm.subject,
        dayOfWeek: schForm.dayOfWeek,
        startTime: schForm.startTime,
        endTime: schForm.endTime,
        room: schForm.room,
      });
      showToast('Jadwal belajar berhasil disimpan.');
      setSchModal(false);
    } catch (error) {
      showToast(formatReadableError(error), 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportAttendanceCsv = () => {
    exportToCsv(
      'rekap-absensi-rz-bimbel.csv',
      ['Tanggal', 'Siswa', 'Mata Pelajaran', 'Guru', 'Status', 'Potong Kuota', 'Topik'],
      data.attendance.map((a) => [
        a.sessionDate,
        a.studentName,
        a.subject,
        a.teacherName,
        ATTENDANCE_LABELS[a.status],
        a.deductsSession ? 'Ya' : 'Tidak',
        a.topic || '',
      ])
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Absensi, Evaluasi & Jadwal"
        description="Input absensi memotong kuota pertemuan secara atomik (Firestore Transaction) dan langsung tampil pada akun Orang Tua & Owner."
        actions={
          <>
            {tab === 'absensi' && data.attendance.length > 0 && (
              <Button variant="secondary" onClick={exportAttendanceCsv}>
                <Download className="w-4 h-4" />
                Ekspor CSV
              </Button>
            )}
            {tab === 'absensi' && canTeach && (
              <Button onClick={() => setAttModal(true)}>
                <Plus className="w-4 h-4" />
                Input Absensi
              </Button>
            )}
            {tab === 'evaluasi' && canTeach && (
              <Button onClick={() => setRepModal(true)}>
                <Plus className="w-4 h-4" />
                Isi Evaluasi
              </Button>
            )}
            {tab === 'jadwal' && isOwner && (
              <Button onClick={() => setSchModal(true)}>
                <Plus className="w-4 h-4" />
                Tambah Jadwal
              </Button>
            )}
          </>
        }
      />

      <SegmentedTabs
        active={tab}
        onChange={setTab}
        items={[
          { id: 'absensi', label: 'Absensi', count: data.attendance.length },
          { id: 'evaluasi', label: 'Laporan Perkembangan', count: data.reports.length },
          { id: 'jadwal', label: 'Jadwal Les', count: data.schedules.length },
        ]}
      />

      {/* Tab Absensi */}
      {tab === 'absensi' &&
        (data.attendance.length === 0 ? (
          <EmptyState
            title="Belum ada catatan absensi"
            description="Saat Guru mengisi absensi, sisa pertemuan paket siswa langsung terpotong otomatis dan notifikasi dikirim ke Orang Tua."
            action={
              canTeach ? (
                <Button onClick={() => setAttModal(true)}>
                  <Plus className="w-4 h-4" />
                  Input Absensi Pertama
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-5 py-3">Siswa</th>
                  <th className="px-5 py-3">Mapel & Topik</th>
                  <th className="px-5 py-3">Pengajar</th>
                  <th className="px-5 py-3">Kuota</th>
                  <th className="px-5 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.attendance.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 text-xs font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatDate(a.sessionDate)}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-900">{a.studentName}</td>
                    <td className="px-5 py-3.5">
                      <p className="text-slate-900">{a.subject}</p>
                      <p className="text-xs text-slate-500">{a.topic || a.notes || '-'}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{a.teacherName}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {a.deductsSession ? 'Terpotong 1 sesi' : 'Tidak memotong'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <StatusText
                        tone={
                          a.status === 'hadir'
                            ? 'positive'
                            : a.status === 'alpa'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {ATTENDANCE_LABELS[a.status]}
                      </StatusText>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {/* Tab Evaluasi */}
      {tab === 'evaluasi' &&
        (data.reports.length === 0 ? (
          <EmptyState
            title="Belum ada laporan perkembangan"
            description="Catatan kemajuan belajar, nilai, kekuatan siswa, dan PR yang diisi Guru akan tampil real-time di akun Orang Tua."
            action={
              canTeach ? (
                <Button onClick={() => setRepModal(true)}>
                  <Plus className="w-4 h-4" />
                  Tulis Laporan Evaluasi
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {data.reports.map((r) => (
              <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
                  <div>
                    <p className="text-xs text-slate-500">
                      {r.subject} · {formatDate(r.sessionDate)} · {r.teacherName}
                    </p>
                    <h3 className="font-display text-base font-semibold text-slate-900 mt-1">
                      {r.studentName}
                    </h3>
                    <p className="text-sm text-slate-700 mt-0.5">{r.topic}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900">
                      {r.score}
                    </p>
                    <StatusText
                      tone={
                        r.comprehension === 'sangat_baik'
                          ? 'positive'
                          : r.comprehension === 'perlu_bimbingan'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      {COMPREHENSION_LABELS[r.comprehension]}
                    </StatusText>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="font-medium text-slate-700">Kelebihan / Progres</p>
                    <p className="text-slate-600 mt-1 leading-relaxed">{r.strengths || '-'}</p>
                  </div>
                  <div>
                    <p className="font-medium text-slate-700">Perlu Ditingkatkan</p>
                    <p className="text-slate-600 mt-1 leading-relaxed">{r.improvements || '-'}</p>
                  </div>
                </div>
                {r.homework && (
                  <div className="pt-3 border-t border-slate-100 text-xs">
                    <span className="font-medium text-slate-700">Tugas / Latihan Rumah: </span>
                    <span className="text-slate-600">{r.homework}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}

      {/* Tab Jadwal */}
      {tab === 'jadwal' &&
        (data.schedules.length === 0 ? (
          <EmptyState
            title="Belum ada jadwal belajar"
            description="Tambahkan jadwal mingguan siswa agar Guru dan Orang Tua memiliki acuan jam belajar yang jelas."
            action={
              isOwner ? (
                <Button onClick={() => setSchModal(true)}>
                  <Plus className="w-4 h-4" />
                  Tambah Jadwal
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                <tr>
                  <th className="px-5 py-3">Hari & Jam</th>
                  <th className="px-5 py-3">Siswa</th>
                  <th className="px-5 py-3">Mata Pelajaran</th>
                  <th className="px-5 py-3">Guru</th>
                  <th className="px-5 py-3">Ruang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.schedules.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="font-medium text-slate-900">{s.dayOfWeek}</p>
                      <p className="font-mono text-xs tabular-nums text-slate-500">
                        {s.startTime} – {s.endTime}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-900">{s.studentName}</td>
                    <td className="px-5 py-3.5 text-slate-700">{s.subject}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{s.teacherName}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{s.room || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {/* Modal Input Absensi */}
      <Modal
        open={attModal}
        title="Input Absensi Sesi Belajar"
        subtitle="Status Hadir / Alpa otomatis mengurangi 1 kuota pertemuan siswa melalui transaksi atomik Firestore."
        onClose={() => setAttModal(false)}
      >
        <form onSubmit={handleSaveAttendance} className="space-y-4">
          <Field label="Pilih Paket Siswa" required>
            <select
              className={inputClass}
              value={attForm.enrollmentId}
              onChange={(e) => {
                const enr = data.enrollments.find((item) => item.id === e.target.value);
                setAttForm({
                  ...attForm,
                  enrollmentId: e.target.value,
                  subject: enr?.subject || attForm.subject,
                });
              }}
              required
            >
              <option value="">-- Pilih paket aktif (sisa &gt; 0) --</option>
              {activeEnrollments.map((enr) => (
                <option key={enr.id} value={enr.id}>
                  {enr.studentName} — {enr.packageName} (Sisa {enr.remainingSessions})
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Tanggal Sesi" required>
              <input
                type="date"
                className={inputClass}
                value={attForm.sessionDate}
                onChange={(e) => setAttForm({ ...attForm, sessionDate: e.target.value })}
                required
              />
            </Field>
            <Field label="Status Kehadiran" required>
              <select
                className={inputClass}
                value={attForm.status}
                onChange={(e) => {
                  const st = e.target.value as AttendanceStatus;
                  setAttForm({
                    ...attForm,
                    status: st,
                    deductsSession: st === 'hadir' || st === 'alpa',
                  });
                }}
              >
                <option value="hadir">Hadir</option>
                <option value="izin">Izin</option>
                <option value="sakit">Sakit</option>
                <option value="alpa">Alpa</option>
              </select>
            </Field>
          </div>
          <Field label="Mata Pelajaran" required>
            <select
              className={inputClass}
              value={attForm.subject}
              onChange={(e) => setAttForm({ ...attForm, subject: e.target.value })}
            >
              {SUBJECT_OPTIONS.map((subj) => (
                <option key={subj} value={subj}>{subj}</option>
              ))}
            </select>
          </Field>
          <Field label="Topik Materi Sesi Ini">
            <input
              className={inputClass}
              value={attForm.topic}
              onChange={(e) => setAttForm({ ...attForm, topic: e.target.value })}
              placeholder="Contoh: Persamaan Linear Satu Variabel"
            />
          </Field>
          <Field label="Catatan Tambahan">
            <textarea
              rows={2}
              className={inputClass}
              value={attForm.notes}
              onChange={(e) => setAttForm({ ...attForm, notes: e.target.value })}
            />
          </Field>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={attForm.deductsSession}
              onChange={(e) => setAttForm({ ...attForm, deductsSession: e.target.checked })}
              className="accent-teal-700 w-4 h-4"
            />
            Kurangi 1 pertemuan dari kuota paket siswa
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setAttModal(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Absensi'}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Evaluasi */}
      <Modal
        open={repModal}
        title="Laporan Perkembangan Siswa"
        subtitle="Orang tua akan menerima notifikasi otomatis begitu laporan disimpan."
        onClose={() => setRepModal(false)}
      >
        <form onSubmit={handleSaveReport} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Pilih Siswa" required>
              <select
                className={inputClass}
                value={repForm.studentId}
                onChange={(e) => setRepForm({ ...repForm, studentId: e.target.value })}
                required
              >
                <option value="">-- Pilih siswa --</option>
                {data.students.filter((s) => s.status === 'aktif').map((s) => (
                  <option key={s.id} value={s.id}>{s.fullName}</option>
                ))}
              </select>
            </Field>
            <Field label="Tanggal" required>
              <input
                type="date"
                className={inputClass}
                value={repForm.sessionDate}
                onChange={(e) => setRepForm({ ...repForm, sessionDate: e.target.value })}
                required
              />
            </Field>
            <Field label="Mata Pelajaran" required>
              <select
                className={inputClass}
                value={repForm.subject}
                onChange={(e) => setRepForm({ ...repForm, subject: e.target.value })}
              >
                {SUBJECT_OPTIONS.map((subj) => (
                  <option key={subj} value={subj}>{subj}</option>
                ))}
              </select>
            </Field>
            <Field label="Nilai Pemahaman (0–100)" required>
              <input
                type="number"
                min={0}
                max={100}
                className={`${inputClass} font-mono`}
                value={repForm.score}
                onChange={(e) => setRepForm({ ...repForm, score: Number(e.target.value) })}
                required
              />
            </Field>
          </div>
          <Field label="Topik Pembelajaran" required>
            <input
              className={inputClass}
              value={repForm.topic}
              onChange={(e) => setRepForm({ ...repForm, topic: e.target.value })}
              placeholder="Contoh: Operasi Pecahan Campuran"
              required
            />
          </Field>
          <Field label="Tingkat Pemahaman" required>
            <select
              className={inputClass}
              value={repForm.comprehension}
              onChange={(e) => setRepForm({ ...repForm, comprehension: e.target.value as ComprehensionLevel })}
            >
              <option value="sangat_baik">Sangat Baik</option>
              <option value="baik">Baik</option>
              <option value="perlu_bimbingan">Perlu Bimbingan</option>
            </select>
          </Field>
          <Field label="Kekuatan / Hal yang Sudah Baik">
            <textarea rows={2} className={inputClass} value={repForm.strengths} onChange={(e) => setRepForm({ ...repForm, strengths: e.target.value })} />
          </Field>
          <Field label="Hal yang Perlu Ditingkatkan">
            <textarea rows={2} className={inputClass} value={repForm.improvements} onChange={(e) => setRepForm({ ...repForm, improvements: e.target.value })} />
          </Field>
          <Field label="Tugas / Latihan Rumah">
            <input className={inputClass} value={repForm.homework} onChange={(e) => setRepForm({ ...repForm, homework: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setRepModal(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Laporan'}</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Jadwal */}
      <Modal open={schModal} title="Tambah Jadwal Belajar" onClose={() => setSchModal(false)}>
        <form onSubmit={handleSaveSchedule} className="space-y-4">
          <Field label="Pilih Siswa" required>
            <select className={inputClass} value={schForm.studentId} onChange={(e) => setSchForm({ ...schForm, studentId: e.target.value })} required>
              <option value="">-- Pilih siswa --</option>
              {data.students.filter((s) => s.status === 'aktif').map((s) => (
                <option key={s.id} value={s.id}>{s.fullName} ({s.grade})</option>
              ))}
            </select>
          </Field>
          <Field label="Pilih Guru">
            <select className={inputClass} value={schForm.teacherId} onChange={(e) => setSchForm({ ...schForm, teacherId: e.target.value })}>
              <option value="">-- Pilih guru pengajar --</option>
              {data.teachers.filter((t) => t.status === 'aktif').map((t) => (
                <option key={t.id} value={t.id}>{t.fullName}</option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Mata Pelajaran">
              <select className={inputClass} value={schForm.subject} onChange={(e) => setSchForm({ ...schForm, subject: e.target.value })}>
                {SUBJECT_OPTIONS.map((subj) => (
                  <option key={subj} value={subj}>{subj}</option>
                ))}
              </select>
            </Field>
            <Field label="Hari">
              <select className={inputClass} value={schForm.dayOfWeek} onChange={(e) => setSchForm({ ...schForm, dayOfWeek: e.target.value as ScheduleDay })}>
                {SCHEDULE_DAYS.map((day) => (
                  <option key={day} value={day}>{day}</option>
                ))}
              </select>
            </Field>
            <Field label="Jam Mulai">
              <input type="time" className={inputClass} value={schForm.startTime} onChange={(e) => setSchForm({ ...schForm, startTime: e.target.value })} required />
            </Field>
            <Field label="Jam Selesai">
              <input type="time" className={inputClass} value={schForm.endTime} onChange={(e) => setSchForm({ ...schForm, endTime: e.target.value })} required />
            </Field>
          </div>
          <Field label="Ruangan / Kelas">
            <input className={inputClass} value={schForm.room} onChange={(e) => setSchForm({ ...schForm, room: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setSchModal(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Jadwal'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
