import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppEnv } from "../lib/auth";
import {
  documentParamSchema,
  idParamSchema,
  idpInputSchema,
  idpListQuerySchema,
} from "../lib/idp-contract";
import {
  listCentralAcademicYears,
  requireCentralAcademicYear,
} from "../lib/academic-years";
import { zValidator } from "../lib/validation";
import { requirePermission } from "../middleware/permission";
import { documentUploadRateLimit } from "../middleware/rate-limit";
import {
  DocumentValidationError,
  downloadDocument,
  uploadOwnDocuments,
} from "../services/document-service";
import {
  createOwnIdpEntry,
  getOwnDashboard,
  getOwnIdpEntry,
  listOwnIdpEntries,
} from "../services/idp-service";
import {
  createDeleteRequest,
  createEditRequest,
  PendingChangeRequestError,
  ReviewForbiddenError,
} from "../services/idp-change-request-service";
import { parseIdempotencyKey } from "../lib/idempotency";

const idpRoutes = new Hono<AppEnv>();

idpRoutes.get(
  "/academic-years",
  requirePermission("idp.read"),
  async (context) => {
    return context.json({ data: await listCentralAcademicYears() });
  },
);

idpRoutes.get(
  "/dashboard",
  requirePermission("dashboard.read"),
  async (context) => {
    const data = await getOwnDashboard(context.get("auth"));
    return context.json({ data });
  },
);

idpRoutes.get(
  "/",
  requirePermission("idp.read"),
  zValidator("query", idpListQuerySchema),
  async (context) => {
    const result = await listOwnIdpEntries(
      context.get("auth"),
      context.req.valid("query"),
    );
    return context.json(result);
  },
);

idpRoutes.post(
  "/",
  requirePermission("idp.create"),
  zValidator("json", idpInputSchema),
  async (context) => {
    const idempotencyKey = parseIdempotencyKey(
      context.req.header("Idempotency-Key"),
    );
    if (!idempotencyKey) {
      return context.json(
        { error: { code: "invalid_idempotency_key", message: "A UUID Idempotency-Key header is required" } },
        400,
      );
    }
    const input = context.req.valid("json");
    const academicYear = await requireCentralAcademicYear(input.academicYearId);
    if (!academicYear) {
      return context.json(
        { error: { code: "invalid_academic_year", message: "Select an active academic year from Central" } },
        422,
      );
    }
    const data = await createOwnIdpEntry(
      context.get("auth"),
      {
        ...input,
        academicYearName: academicYear.academicYear,
      },
      idempotencyKey,
    );
    return context.json({ data }, 201);
  },
);

idpRoutes.post(
  "/:id/documents",
  requirePermission("idp.create"),
  documentUploadRateLimit,
  bodyLimit({
    maxSize: 26 * 1024 * 1024,
    onError: (context) =>
      context.json(
        {
          error: {
            code: "payload_too_large",
            message: "The combined upload size exceeds 25 MB",
          },
        },
        413,
      ),
  }),
  zValidator("param", idParamSchema),
  async (context) => {
    const idempotencyKey = parseIdempotencyKey(
      context.req.header("Idempotency-Key"),
    );
    if (!idempotencyKey) {
      return context.json(
        { error: { code: "invalid_idempotency_key", message: "A UUID Idempotency-Key header is required" } },
        400,
      );
    }
    const body = await context.req.parseBody({ all: true });
    const value = body.files;
    const files = (Array.isArray(value) ? value : [value]).filter(
      (item): item is File => item instanceof File && item.size > 0,
    );
    try {
      const data = await uploadOwnDocuments(
        context.get("auth"),
        context.req.valid("param").id,
        files,
        idempotencyKey,
      );
      if (!data) {
        return context.json(
          { error: { code: "not_found", message: "IDP entry not found" } },
          404,
        );
      }
      return context.json({ data }, 201);
    } catch (error) {
      if (error instanceof DocumentValidationError) {
        return context.json(
          {
            error: {
              code: "document_validation_error",
              message: error.message,
            },
          },
          422,
        );
      }
      throw error;
    }
  },
);

idpRoutes.get(
  "/:id/documents/:documentId/download",
  requirePermission("idp.read"),
  zValidator("param", documentParamSchema),
  async (context) => {
    const params = context.req.valid("param");
    const document = await downloadDocument(
      context.get("auth"),
      params.id,
      params.documentId,
    );
    if (!document) {
      return context.json(
        { error: { code: "not_found", message: "Document not found" } },
        404,
      );
    }
    context.header("Content-Type", document.mimeType);
    context.header(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(document.originalName)}`,
    );
    context.header("Cache-Control", "private, no-store");
    return context.body(document.data.buffer as ArrayBuffer);
  },
);

idpRoutes.get(
  "/:id",
  requirePermission("idp.read"),
  zValidator("param", idParamSchema),
  async (context) => {
    const data = await getOwnIdpEntry(
      context.get("auth"),
      context.req.valid("param").id,
    );
    if (!data) {
      return context.json(
        { error: { code: "not_found", message: "IDP entry not found" } },
        404,
      );
    }
    return context.json({ data });
  },
);

idpRoutes.post(
  "/:id/edit-request",
  requirePermission("idp.update"),
  zValidator("param", idParamSchema),
  zValidator("json", idpInputSchema),
  async (context) => {
    try {
      const idempotencyKey = parseIdempotencyKey(
        context.req.header("Idempotency-Key"),
      );
      if (!idempotencyKey) {
        return context.json(
          { error: { code: "invalid_idempotency_key", message: "A UUID Idempotency-Key header is required" } },
          400,
        );
      }
      const input = context.req.valid("json");
      const academicYear = await requireCentralAcademicYear(input.academicYearId);
      if (!academicYear) {
        return context.json(
          { error: { code: "invalid_academic_year", message: "Select an active academic year from Central" } },
          422,
        );
      }
      const data = await createEditRequest(
        context.get("auth"),
        context.req.valid("param").id,
        { ...input, academicYearName: academicYear.academicYear },
        idempotencyKey,
      );
      if (!data) {
        return context.json(
          { error: { code: "not_found", message: "IDP entry not found" } },
          404,
        );
      }
      return context.json({ data }, 201);
    } catch (error) {
      if (error instanceof PendingChangeRequestError) {
        return context.json(
          { error: { code: "request_pending", message: error.message } },
          409,
        );
      }
      if (error instanceof ReviewForbiddenError) {
        return context.json(
          { error: { code: "unit_unavailable", message: error.message } },
          409,
        );
      }
      throw error;
    }
  },
);

idpRoutes.post(
  "/:id/delete-request",
  requirePermission("idp.delete"),
  zValidator("param", idParamSchema),
  async (context) => {
    try {
      const idempotencyKey = parseIdempotencyKey(
        context.req.header("Idempotency-Key"),
      );
      if (!idempotencyKey) {
        return context.json(
          { error: { code: "invalid_idempotency_key", message: "A UUID Idempotency-Key header is required" } },
          400,
        );
      }
      const data = await createDeleteRequest(
        context.get("auth"),
        context.req.valid("param").id,
        idempotencyKey,
      );
      if (!data) {
        return context.json(
          { error: { code: "not_found", message: "IDP entry not found" } },
          404,
        );
      }
      return context.json({ data }, 201);
    } catch (error) {
      if (error instanceof PendingChangeRequestError) {
        return context.json(
          { error: { code: "request_pending", message: error.message } },
          409,
        );
      }
      if (error instanceof ReviewForbiddenError) {
        return context.json(
          { error: { code: "unit_unavailable", message: error.message } },
          409,
        );
      }
      throw error;
    }
  },
);

export default idpRoutes;
