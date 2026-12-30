import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './components/AuthContext';
import { DashboardShell } from './components/DashboardShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  AccessDeniedView,
  LoginView,
  PendingApprovalView,
  WrongPortalView,
} from './components/LoginView';
import { ToastProvider } from './components/ToastContext';
import { useBimbelData } from './hooks/useBimbelData';
import {
  parseInvoiceIdFromLocation,
  parsePortalFromLocation,
  parseStudentIdFromLocation,
  setInvoiceHash,
  setPortalHash,
  setStudentHash,
  type PortalKey,
} from './lib/portals';
import { AdminToolsPage } from './pages/AdminToolsPage';
import { BillingPage } from './pages/BillingPage';
import { MaterialsPage } from './pages/MaterialsPage';
import { OperationsPage } from './pages/OperationsPage';
import { OverviewPage } from './pages/OverviewPage';
import { PackagesPage } from './pages/PackagesPage';
import { PeoplePage } from './pages/PeoplePage';
import { StudentDetailPage } from './pages/StudentDetailPage';
import { StudentsPage } from './pages/StudentsPage';
import type { AppPage } from './types/models';

function BimbelAppShell() {
  const { user, profile, authReady, accessDeniedReason, deniedEmail, clearAccessDenied } =
    useAuth();
  const [selectedPortal, setSelectedPortal] = useState<PortalKey | null>(() =>
    parsePortalFromLocation()
  );
  const [activeStudentId, setActiveStudentId] = useState<string | null>(() =>
    parseStudentIdFromLocation()
  );
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(() =>
    parseInvoiceIdFromLocation()
  );
  const [ownerPreviewPortal, setOwnerPreviewPortal] = useState<PortalKey>('owner');
  const [activePage, setActivePage] = useState<AppPage>(() => {
    if (parseStudentIdFromLocation()) return 'siswa';
    if (parseInvoiceIdFromLocation()) return 'keuangan';
    return 'beranda';
  });
  const data = useBimbelData(profile, authReady);

  useEffect(() => {
    const handleHashChange = () => {
      const studentId = parseStudentIdFromLocation();
      if (studentId) {
        setActiveStudentId(studentId);
        setActiveInvoiceId(null);
        setActivePage('siswa');
        return;
      }
      const invoiceId = parseInvoiceIdFromLocation();
      if (invoiceId) {
        setActiveStudentId(null);
        setActiveInvoiceId(invoiceId);
        setActivePage('keuangan');
        return;
      }
      setActiveStudentId(null);
      setActiveInvoiceId(null);
      const next = parsePortalFromLocation();
      setSelectedPortal(next);
      if (profile?.role === 'owner' && next) {
        setOwnerPreviewPortal(next);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [profile?.role]);

  useEffect(() => {
    if (profile?.role === 'owner' && selectedPortal && !activeStudentId && !activeInvoiceId) {
      setOwnerPreviewPortal(selectedPortal);
    }
  }, [profile?.role, selectedPortal, activeStudentId, activeInvoiceId]);

  const handleSelectPortal = (portal: PortalKey | null) => {
    setActiveStudentId(null);
    setActiveInvoiceId(null);
    setSelectedPortal(portal);
    setPortalHash(portal);
  };

  const handleOpenStudent = (studentId: string) => {
    setActiveInvoiceId(null);
    setActiveStudentId(studentId);
    setActivePage('siswa');
    setStudentHash(studentId);
  };

  const handleClearInvoiceId = () => {
    setActiveInvoiceId(null);
    if (profile?.role === 'owner') {
      setPortalHash(ownerPreviewPortal);
    } else if (profile?.role === 'guru' || profile?.role === 'orang_tua') {
      setPortalHash(profile.role);
    } else {
      setInvoiceHash(null);
    }
  };

  const handleBackFromStudent = () => {
    setActiveStudentId(null);
    setActivePage('siswa');
    if (profile?.role === 'owner') {
      setPortalHash(ownerPreviewPortal);
    } else if (profile?.role === 'guru' || profile?.role === 'orang_tua') {
      setPortalHash(profile.role);
    } else {
      setStudentHash(null);
    }
  };

  const handleNavigate = (page: AppPage) => {
    setActiveStudentId(null);
    setActiveInvoiceId(null);
    setActivePage(page);
    if (profile?.role === 'owner') {
      setPortalHash(ownerPreviewPortal);
    } else if (profile?.role === 'guru' || profile?.role === 'orang_tua') {
      setPortalHash(profile.role);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="font-display text-lg font-semibold text-slate-900">RZ Bimbel</p>
          <p className="text-xs text-slate-500">
            Menghubungkan ke Firebase Authentication & Cloud Firestore...
          </p>
        </div>
      </div>
    );
  }

  if (accessDeniedReason) {
    return (
      <AccessDeniedView
        reason={accessDeniedReason}
        email={deniedEmail}
        onBackToLogin={clearAccessDenied}
      />
    );
  }

  if (!user || !profile) {
    return (
      <LoginView
        selectedPortal={selectedPortal}
        requestedStudentId={activeStudentId}
        requestedInvoiceId={activeInvoiceId}
        onSelectPortal={handleSelectPortal}
      />
    );
  }

  if (profile.role === 'pending' || profile.status !== 'aktif') {
    return <PendingApprovalView requestedPortal={selectedPortal} />;
  }

  const actualRole: PortalKey =
    profile.role === 'owner' || profile.role === 'guru' || profile.role === 'orang_tua'
      ? profile.role
      : 'orang_tua';

  // Enforce portal gate if non-owner opens another role's portal link (skipped for direct student/invoice links)
  if (
    !activeStudentId &&
    !activeInvoiceId &&
    actualRole !== 'owner' &&
    selectedPortal &&
    selectedPortal !== actualRole
  ) {
    return (
      <WrongPortalView
        actualPortal={actualRole}
        requestedPortal={selectedPortal}
        onGoToAuthorized={() => handleSelectPortal(actualRole)}
      />
    );
  }

  const activePortal: PortalKey = actualRole === 'owner' ? ownerPreviewPortal : actualRole;

  const handleSwitchPreviewPortal = (portal: PortalKey) => {
    if (actualRole !== 'owner') return;
    setActiveStudentId(null);
    setActiveInvoiceId(null);
    setOwnerPreviewPortal(portal);
    setSelectedPortal(portal);
    setPortalHash(portal);
    setActivePage('beranda');
  };

  const effectivePage: AppPage =
    activePortal !== 'owner' && (activePage === 'pengguna' || activePage === 'admin')
      ? 'beranda'
      : activePortal === 'guru' && activePage === 'keuangan'
        ? 'beranda'
        : activeInvoiceId && actualRole !== 'guru'
          ? 'keuangan'
          : activePage;

  return (
    <DashboardShell
      activePortal={activePortal}
      actualRole={actualRole}
      onSwitchPreviewPortal={handleSwitchPreviewPortal}
      activePage={effectivePage}
      onNavigate={handleNavigate}
      notifications={data.notifications}
    >
      {activeStudentId ? (
        <StudentDetailPage
          studentId={activeStudentId}
          data={data}
          onBack={handleBackFromStudent}
          onOpenOperations={() => handleNavigate('operasional')}
          onOpenBilling={() => handleNavigate('keuangan')}
        />
      ) : activeInvoiceId && actualRole === 'guru' ? (
        <div className="max-w-lg mx-auto my-12 bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <h1 className="font-display text-lg font-semibold text-slate-900">
            Akses Tagihan Dibatasi
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Akun Guru tidak memiliki akses ke dokumen tagihan dan pembayaran. Tautan invoice ini
            hanya dapat dibuka oleh Owner atau Wali Murid yang terhubung dengan siswa tersebut.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => handleNavigate('beranda')}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-700 hover:bg-indigo-800 rounded-lg cursor-pointer"
            >
              Kembali ke Portal Guru
            </button>
          </div>
        </div>
      ) : (
        <>
          {effectivePage === 'beranda' && (
            <OverviewPage
              activePortal={activePortal}
              actualRole={actualRole}
              onSwitchPreviewPortal={handleSwitchPreviewPortal}
              data={data}
              onNavigate={handleNavigate}
            />
          )}
          {effectivePage === 'siswa' && (
            <StudentsPage data={data} onOpenStudent={handleOpenStudent} />
          )}
          {effectivePage === 'paket' && <PackagesPage data={data} />}
          {effectivePage === 'operasional' && <OperationsPage data={data} />}
          {effectivePage === 'materi' && <MaterialsPage data={data} />}
          {effectivePage === 'keuangan' && (
            <BillingPage
              data={data}
              initialInvoiceId={activeInvoiceId}
              onClearInvoiceId={handleClearInvoiceId}
            />
          )}
          {effectivePage === 'pengguna' && actualRole === 'owner' && <PeoplePage data={data} />}
          {effectivePage === 'admin' && actualRole === 'owner' && <AdminToolsPage data={data} />}
        </>
      )}
    </DashboardShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BimbelAppShell />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
