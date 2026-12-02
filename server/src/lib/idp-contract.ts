import { z } from "zod";
import { IdpCategory } from "../generated/prisma/enums";

export const MAX_IDP_DURATION_MINUTES = 365 * 24 * 60;

export const categoryValues = [
  "career",
  "physical-health",
  "spirituality",
  "mental-health",
  "community",
] as const;

export const categorySchema = z.enum(categoryValues).transform((value) => {
  const categories: Record<(typeof categoryValues)[number], IdpCategory> = {
    career: IdpCategory.CAREER,
    "physical-health": IdpCategory.PHYSICAL_HEALTH,
    spirituality: IdpCategory.SPIRITUALITY,
    "mental-health": IdpCategory.MENTAL_HEALTH,
    community: IdpCategory.COMMUNITY_INVOLVEMENT,
  };
  return categories[value];
});

export const idpInputSchema = z.object({
  category: categorySchema,
  activity: z.string().trim().min(3).max(2_000),
  durationMinutes: z
    .number()
    .int()
    .positive()
    .max(MAX_IDP_DURATION_MINUTES),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
});

export const idpListQuerySchema = paginationSchema.extend({
  category: categorySchema.optional(),
});

export const idParamSchema = z.object({
  id: z.uuid(),
});

export const documentParamSchema = z.object({
  id: z.uuid(),
  documentId: z.uuid(),
});

export const personParamSchema = z.object({
  personId: z.string().trim().min(1).max(191),
});

export const changeRequestParamSchema = z.object({
  requestId: z.uuid(),
});

export const changeRequestListSchema = paginationSchema.extend({
  status: z.enum(["pending", "approved", "rejected"]).default("pending"),
});

export const changeRequestReviewSchema = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    note: z.string().trim().max(1_000).optional(),
  })
  .superRefine((value, context) => {
    if (value.decision === "rejected" && !value.note) {
      context.addIssue({
        code: "custom",
        path: ["note"],
        message: "A rejection reason is required",
      });
    }
  });

export function toCategorySlug(category: IdpCategory): (typeof categoryValues)[number] {
  const categories: Record<IdpCategory, (typeof categoryValues)[number]> = {
    CAREER: "career",
    PHYSICAL_HEALTH: "physical-health",
    SPIRITUALITY: "spirituality",
    MENTAL_HEALTH: "mental-health",
    COMMUNITY_INVOLVEMENT: "community",
  };
  return categories[category];
}
