import React, { useState } from 'react';
import {
  Bell,
  CalendarCheck2,
  DatabaseBackup,
  Eye,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Package,
  Receipt,
  Users,
  X,
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { formatDateTime } from '../lib/format';
import { PORTAL_DEFINITIONS, PORTAL_LIST, type PortalKey } from '../lib/portals';
import { useAuth } from './AuthContext';
import { SharePortalsModal } from './SharePortalsModal';
import { ROLE_LABELS, type AppPage, type NotificationItem } from '../types/models';

interface NavItem {
  id: AppPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PORTAL_NAV_ITEMS: Record<PortalKey, NavItem[]> = {
  owner: [
    { id: 'beranda', label: 'Ringkasan', icon: LayoutDashboard },
    { id: 'siswa', label: 'Data Siswa', icon: GraduationCap },
    { id: 'paket', label: 'Paket & Kuota', icon: Package },
    { id: 'operasional', label: 'Absensi & Evaluasi', icon: CalendarCheck2 },
    { id: 'materi', label: 'Materi Digital', icon: FileText },
    { id: 'keuangan', label: 'Tagihan & Bayar', icon: Receipt },
    { id: 'pengguna', label: 'Guru, Wali & Akses', icon: Users },
    { id: 'admin', label: 'Audit & Cadangan', icon: DatabaseBackup },
  ],
  guru: [
    { id: 'beranda', label: 'Beranda Guru', icon: LayoutDashboard },
    { id: 'siswa', label: 'Siswa Binaan', icon: GraduationCap },
    { id: 'operasional', label: 'Absensi & Evaluasi', icon: CalendarCheck2 },
    { id: 'paket', label: 'Kuota Siswa', icon: Package },
    { id: 'materi', label: 'Materi Ajar', icon: FileText },
  ],
  orang_tua: [
    { id: 'beranda', label: 'Beranda Wali', icon: LayoutDashboard },
    { id: 'siswa', label: 'Profil Anak', icon: GraduationCap },
    { id: 'paket', label: 'Paket Anak', icon: Package },
    { id: 'operasional', label: 'Absensi & Rapor', icon: CalendarCheck2 },
    { id: 'materi', label: 'Materi Belajar', icon: FileText },
    { id: 'keuangan', label: 'Tagihan & Bayar', icon: Receipt },
  ],
};

export function DashboardShell({
  activePortal,
  actualRole,
  onSwitchPreviewPortal,
  activePage,
  onNavigate,
  notifications,
  children,
}: {
  activePortal: PortalKey;
  actualRole: PortalKey;
  onSwitchPreviewPortal: (portal: PortalKey) => void;
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  notifications: NotificationItem[];
  children: React.ReactNode;
}) {
  const { profile, signOut } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const portal = PORTAL_DEFINITIONS[activePortal];
  const PortalIcon = portal.icon;
  const isOwnerAccount = actualRole === 'owner';
  const isPreviewingOtherPortal = isOwnerAccount && activePortal !== 'owner';

  const visibleNav = PORTAL_NAV_ITEMS[activePortal];
  const activeNavLabel = visibleNav.find((n) => n.id === activePage)?.label || visibleNav[0].label;
  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markAsRead = async (item: NotificationItem) => {
    if (item.isRead) return;
    try {
      await updateDoc(doc(db, 'notifications', item.id), { isRead: true });
    } catch (error) {
      console.warn('Gagal memperbarui status notifikasi:', error);
    }
  };

  const renderNavContent = () => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-100 shrink-0">
        <div
          className={`w-9 h-9 rounded-xl ${portal.accentBg} text-white flex items-center justify-center shrink-0 shadow-xs`}
        >
          <PortalIcon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="font-display text-sm font-semibold tracking-tight text-slate-900 truncate leading-tight">
            {portal.title}
          </p>
          <p className="text-[11px] text-slate-500 truncate leading-tight">RZ Bimbel</p>
        </div>
      </div>

      {/* Owner-only Portal Preview Switcher */}
      {isOwnerAccount && (
        <div className="px-3 pt-4 pb-3 border-b border-slate-100">
          <p className="px-2 text-[11px] font-medium text-slate-500 mb-2">
            Pindah / Pratinjau Portal
          </p>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100/90 rounded-xl">
            {PORTAL_LIST.map((p) => {
              const selected = activePortal === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => {
                    onSwitchPreviewPortal(p.key);
                    setDrawerOpen(false);
                  }}
                  className={`px-2 py-1.5 text-[11px] font-medium rounded-lg transition-colors cursor-pointer truncate ${
                    selected
                      ? `${p.accentBg} text-white shadow-xs`
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.key === 'orang_tua' ? 'Wali' : p.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                setDrawerOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? `${portal.accentSoftBg} ${portal.accentSoftText}`
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? portal.accentIconColor : 'text-slate-400'}`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-100 shrink-0">
        <div className="flex items-center gap-3">
          {profile?.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <div
              className={`w-9 h-9 rounded-full ${portal.accentSoftBg} ${portal.accentSoftText} text-xs font-semibold flex items-center justify-center shrink-0`}
            >
              {(profile?.displayName || 'RZ').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900 truncate">{profile?.displayName}</p>
            <p className="text-xs text-slate-500 truncate">{ROLE_LABELS[actualRole]}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={signOut}
          className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar Akun
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white/95 backdrop-blur-sm border-r border-slate-200/80 z-30">
        <div className={`h-1 w-full ${portal.accentBar} shrink-0`} />
        {renderNavContent()}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full shadow-xl z-10 flex flex-col">
            <div className={`h-1 w-full ${portal.accentBar} shrink-0`} />
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              aria-label="Tutup menu"
            >
              <X className="w-5 h-5" />
            </button>
            {renderNavContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl"
              aria-label="Buka navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                {portal.title}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0 relative">
            {isOwnerAccount && (
              <button
                type="button"
                onClick={() => setShareOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tautan Portal</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              aria-label="Notifikasi"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span
                  className={`absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full ${portal.accentBg} text-white text-[10px] font-mono tabular-nums font-medium flex items-center justify-center`}
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setNotifOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 top-12 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-20 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">Notifikasi Real-Time</h3>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {unreadCount} belum dibaca
                    </span>
                  </div>
                  <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        Belum ada notifikasi baru.
                      </div>
                    ) : (
                      notifications.slice(0, 15).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => markAsRead(item)}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                            item.isRead ? 'opacity-70' : `${portal.accentSoftBg}/60`
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-semibold text-slate-900 leading-snug">
                              {item.title}
                            </p>
                            {!item.isRead && (
                              <span className={`text-[11px] font-medium ${portal.accentText} shrink-0`}>
                                Baru
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                            {item.message}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1.5 tabular-nums">
                            {formatDateTime(item.createdAt)}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        {/* Preview Notice Banner for Owner */}
        {isPreviewingOtherPortal && (
          <div className="bg-slate-900 text-slate-100 px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Eye className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span>
                Mode pratinjau Owner: menampilkan antarmuka <strong>{portal.title}</strong>. Aturan
                keamanan Firestore tetap berlaku sesuai akun Anda.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onSwitchPreviewPortal('owner')}
              className="text-white underline font-medium hover:text-slate-200 cursor-pointer whitespace-nowrap"
            >
              Kembali ke Portal Owner
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          {children}
        </main>
      </div>

      {isOwnerAccount && (
        <SharePortalsModal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          onOpenPreview={(p) => {
            onSwitchPreviewPortal(p);
            onNavigate('beranda');
          }}
        />
      )}
    </div>
  );
}
