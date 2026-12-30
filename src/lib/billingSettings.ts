export interface BillingTemplateSettings {
  businessName: string;
  businessAddress: string;
  adminWa: string;
  bankInfo: string;
  footerNote: string;
}

const STORAGE_KEY = 'rz_bimbel_billing_settings_v1';

export const DEFAULT_BILLING_SETTINGS: BillingTemplateSettings = {
  businessName: 'RZ Bimbel',
  businessAddress: 'Bimbingan Belajar Privat & Reguler',
  adminWa: '',
  bankInfo: '',
  footerNote: 'Terima kasih telah mempercayakan pendidikan putra/putri Anda kepada RZ Bimbel.',
};

export function loadBillingSettings(): BillingTemplateSettings {
  if (typeof window === 'undefined') return DEFAULT_BILLING_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_BILLING_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<BillingTemplateSettings>;
    return {
      businessName: (parsed.businessName ?? DEFAULT_BILLING_SETTINGS.businessName).slice(0, 120),
      businessAddress: (parsed.businessAddress ?? DEFAULT_BILLING_SETTINGS.businessAddress).slice(0, 200),
      adminWa: (parsed.adminWa ?? '').slice(0, 30),
      bankInfo: (parsed.bankInfo ?? '').slice(0, 300),
      footerNote: (parsed.footerNote ?? DEFAULT_BILLING_SETTINGS.footerNote).slice(0, 300),
    };
  } catch {
    return DEFAULT_BILLING_SETTINGS;
  }
}

export function saveBillingSettings(settings: BillingTemplateSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearBillingSettings(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

