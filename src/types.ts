export interface PlasticType {
  id: number;
  resinCode: number;
  shortName: string;
  fullName: string;
  fullNameTe: string;
  imageUrl: string;
  usedFor: string;
  usedForTe: string;
  harmLevel: string;
  harmNote: string;
  harmNoteTe: string;
  recyclable: string;
  howToRecycle: string;
  howToRecycleTe: string;
  madeInto: string;
  madeIntoTe: string;
  processStepsJson: string[];
}

export interface ProjectItem {
  id: number;
  slug: string;
  title: string;
  titleTe: string;
  summary: string;
  summaryTe: string;
  description: string;
  descriptionTe: string;
  location: string;
  latitude: string | null;
  longitude: string | null;
  eventDate: string;
  status: string;
  plasticTypes: string[];
  goalKg: number;
  collectedKg: number;
  coverImage: string;
  whatsappLink: string;
  teamLimit: number;
  teamCount?: number;
  volunteerCount?: number;
}

export interface ProjectPhoto {
  id: number;
  projectId: number;
  teamId?: number | null;
  imageData: string;
  caption: string;
  altText: string;
  photographer: string;
  license: string;
  status: string;
  isCover: boolean;
  createdAt?: string;
  projectTitle?: string;
  projectSlug?: string;
  teamName?: string;
}

export interface StatItem {
  id: number;
  metricKey: string;
  label: string;
  labelTe: string;
  valueNumeric: string;
  unit: string;
  displayValue: string;
  scope: string;
  sourceName: string;
  sourceUrl: string;
  dataYear: string;
  lastFetchedAt?: string;
}

export interface FundItem {
  id: number;
  slug: string;
  title: string;
  titleTe: string;
  description: string;
  descriptionTe: string;
  category: string;
  projectId: number | null;
  goalInr: number;
  raisedInr: number;
  active: boolean;
}

export interface PriceItem {
  id: number;
  resinCode: string;
  grade: string;
  pricePerKgMin: number;
  pricePerKgMax: number;
  city: string;
  sourceName: string;
  sourceUrl: string;
  isOverride: boolean;
  trendJson: Array<{ month: string; price: number }>;
  updatedAt?: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface AboutPageData {
  id?: number;
  language: 'en' | 'te';
  status: string;
  title: string;
  contentHtml: string;
  draftTitle?: string;
  draftContentHtml?: string;
  faqJson: FaqItem[];
  draftFaqJson?: FaqItem[];
  seoTitle: string;
  seoDescription: string;
  shareImage: string;
  updatedBy?: string;
  publishedAt?: string;
  updatedAt?: string;
}
