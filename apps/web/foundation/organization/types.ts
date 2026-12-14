export type OrganizationSize = "SIZE_1_10" | "SIZE_11_50" | "SIZE_51_200" | "SIZE_201_1000" | "SIZE_1001_PLUS";

export const SIZE_LABELS: Record<OrganizationSize, string> = {
  SIZE_1_10: "1–10 people",
  SIZE_11_50: "11–50 people",
  SIZE_51_200: "51–200 people",
  SIZE_201_1000: "201–1,000 people",
  SIZE_1001_PLUS: "1,000+ people",
};

export interface OrganizationProfile {
  id: string;
  name: string;
  slug: string;
  size: OrganizationSize | null;
  industry: string | null;
  legalName: string | null;
  website: string | null;
  description: string | null;
  country: string | null;
  timezone: string;
  currency: string;
  defaultLanguage: string;
  languages: string[];
  role: string;
  createdAt: string;
  updatedAt: string;
}

export interface Localization {
  country: string | null;
  countryName: string | null;
  timezone: string;
  currency: string;
  defaultLanguage: string;
  languages: string[];
}

export interface Branding {
  organizationId: string;
  logoUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  fontFamily: string | null;
  emailFooter: string | null;
  updatedAt: string | null;
}

export type BrandingAsset = "logo" | "logoDark" | "favicon";

export interface BusinessDay {
  dayOfWeek: number;
  dayName: string;
  isWorkingDay: boolean;
  opensAt: string | null;
  closesAt: string | null;
}

export interface BusinessHours {
  timezone: string;
  days: BusinessDay[];
}

export interface Holiday {
  id: string;
  name: string;
  date: string;
  recurring: boolean;
  description: string | null;
  occursOn: string;
  createdAt: string;
  updatedAt: string;
}

export interface Location {
  id: string;
  name: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  region: string | null;
  postalCode: string | null;
  country: string;
  timezone: string | null;
  phone: string | null;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}
