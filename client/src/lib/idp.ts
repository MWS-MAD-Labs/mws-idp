export type IdpCategory =
  | "career"
  | "physical-health"
  | "spirituality"
  | "mental-health"
  | "community";

export type IdpDocument = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  downloadUrl: `/api/${string}`;
};

export type IdpRequestStatus = "pending" | "approved" | "rejected";
export type IdpRequestType = "edit" | "delete";

export type IdpChangeRequestSummary = {
  id: string;
  type: IdpRequestType;
  status: IdpRequestStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  expiresAt: string;
  createdAt: string;
};

export type AcademicYear = {
  academicYearId: string;
  academicYear: string;
  startDate: string;
  endDate: string | null;
};

export type IdpEntry = {
  id: string;
  centralOrganizationId: string;
  centralPersonId: string;
  category: IdpCategory;
  academicYearId: string | null;
  academicYearName: string | null;
  activity: string;
  durationMinutes: number;
  documents: IdpDocument[];
  latestRequest: IdpChangeRequestSummary | null;
  createdAt: string;
  updatedAt: string;
};

export const categoryOptions: Array<{ id: IdpCategory; label: string }> = [
  { id: "career", label: "Career" },
  { id: "physical-health", label: "Physical Health" },
  { id: "spirituality", label: "Spirituality" },
  { id: "mental-health", label: "Mental Health" },
  { id: "community", label: "Community Involvement" },
];

export function categoryLabel(value: IdpCategory) {
  return categoryOptions.find((category) => category.id === value)?.label ?? value;
}

export function fileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
