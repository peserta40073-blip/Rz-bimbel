# Security Spec — RZ Bimbel Management System

## 1. Data Invariants (Master Source of Truth)
- `users/{userId}` adalah sumber otoritas tunggal untuk peran RBAC (`owner`, `guru`, `orang_tua`, `pending`) dan status (`aktif`/`nonaktif`). Email bootstrap owner adalah `peserta.40073@ppg.belajar.id` dengan syarat mutlak `request.auth.token.email_verified == true`.
- Pengguna baru tidak dapat menaikkan hak akses (`role`) sendiri menjadi `owner`, `guru`, atau `orang_tua`.
- Guru hanya dapat membaca/memperbarui data operasional (`students`, `enrollments`, `attendance`, `schedules`, `learning_reports`) apabila `request.auth.uid in resource.data.teacherUids`.
- Guru tidak dapat mengakses atau mengubah `invoices`, `payments`, `parents`, maupun menghapus data penting.
- Orang Tua hanya dapat membaca data anak apabila `request.auth.uid in resource.data.parentUids` dan tidak dapat mengubah `attendance`, `learning_reports`, `students`, atau `enrollments`.
- Orang Tua dapat membuat `payments` berstatus `menunggu_konfirmasi` dan memperbarui `invoices` terkait ke `menunggu_konfirmasi` untuk tagihan anaknya sendiri.
- Hanya Owner yang dapat mengonfirmasi/menolak pembayaran (`dikonfirmasi`/`ditolak`), mengubah status tagihan ke `lunas`, mengelola akun, serta menghapus dokumen (dengan preferensi soft-delete `status: 'nonaktif'`).
- Semua `createdAt` dan `updatedAt` wajib divalidasi sama dengan `request.time`. Semua string memiliki batas `.size()` dan semua ID path divalidasi dengan `isValidId()`.

## 2. Dirty Dozen Payloads (Wajib Ditolak `PERMISSION_DENIED`)
1. **Privilege Escalation on Create (`users`)**: User non-owner membuat `/users/{uid}` dengan `{ role: "owner" }`.
2. **Role Tampering on Update (`users`)**: Guru mengubah `/users/{uid}` miliknya dari `role: "guru"` menjadi `role: "owner"`.
3. **Unverified Email Spoofing**: Token email cocok dengan owner namun `email_verified: false`.
4. **Shadow Field Injection (`students`)**: Menambahkan field liar `{ isAdmin: true }` saat membuat dokumen siswa.
5. **Teacher Modifying Invoice (`invoices`)**: Guru melakukan update `status: "lunas"` pada tagihan siswa.
6. **Parent Modifying Attendance (`attendance`)**: Orang Tua mengubah status absensi dari `alpa` menjadi `hadir`.
7. **Parent Confirming Own Payment (`payments`)**: Orang Tua langsung membuat dokumen pembayaran dengan `status: "dikonfirmasi"`.
8. **Cross-Tenant Student Read (`students`)**: Orang Tua A membaca dokumen siswa milik Orang Tua B (`parentUids` tidak memuat UID A).
9. **Blanket List Query (`invoices`)**: Pengguna non-owner memanggil `list` tanpa filter `parentUids`.
10. **ID Poisoning**: Membuat dokumen dengan path ID 200 karakter atau mengandung karakter ilegal `$`/spasi.
11. **Client Timestamp Forgery**: Mengirim `createdAt` buatan klien alih-alih `serverTimestamp()`.
12. **Audit Log Deletion / Tampering (`audit_logs`)**: Guru atau Orang Tua mencoba mengubah atau menghapus log audit.

## 3. Terminal State Locking
- `payments` berstatus `dikonfirmasi` tidak dapat diubah oleh non-owner.
- `invoices` berstatus `lunas` tidak dapat diubah oleh non-owner.
- `audit_logs` bersifat append-only (tidak dapat diubah/dihapus kecuali Owner).
