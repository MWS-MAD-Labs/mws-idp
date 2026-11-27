import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppEnv } from "../lib/auth";
import {
  documentParamSchema,
  idParamSchema,
  idpInputSchema,
  idpListQuerySchema,
  idpUpdateSchema,
} from "../lib/idp-contract";
import { zValidator } from "../lib/validation";
import { requirePermission } from "../middleware/permission";
import { documentUploadRateLimit } from "../middleware/rate-limit";
import {
  deleteOwnDocument,
  DocumentValidationError,
  downloadDocument,
  uploadOwnDocuments,
} from "../services/document-service";
import {
  createOwnIdpEntry,
  deleteOwnIdpEntry,
  getOwnDashboard,
  getOwnIdpEntry,
  listOwnIdpEntries,
  updateOwnIdpEntry,
} from "../services/idp-service";

const idpRoutes = new Hono<AppEnv>();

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
    const data = await createOwnIdpEntry(
      context.get("auth"),
      context.req.valid("json"),
    );
    return context.json({ data }, 201);
  },
);

idpRoutes.post(
  "/:id/documents",
  requirePermission("idp.update"),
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

idpRoutes.delete(
  "/:id/documents/:documentId",
  requirePermission("idp.update"),
  zValidator("param", documentParamSchema),
  async (context) => {
    const params = context.req.valid("param");
    const deleted = await deleteOwnDocument(
      context.get("auth"),
      params.id,
      params.documentId,
    );
    if (!deleted) {
      return context.json(
        { error: { code: "not_found", message: "Document not found" } },
        404,
      );
    }
    return context.body(null, 204);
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

idpRoutes.patch(
  "/:id",
  requirePermission("idp.update"),
  zValidator("param", idParamSchema),
  zValidator("json", idpUpdateSchema),
  async (context) => {
    const data = await updateOwnIdpEntry(
      context.get("auth"),
      context.req.valid("param").id,
      context.req.valid("json"),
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

idpRoutes.delete(
  "/:id",
  requirePermission("idp.delete"),
  zValidator("param", idParamSchema),
  async (context) => {
    const deleted = await deleteOwnIdpEntry(
      context.get("auth"),
      context.req.valid("param").id,
    );
    if (!deleted) {
      return context.json(
        { error: { code: "not_found", message: "IDP entry not found" } },
        404,
      );
    }
    return context.body(null, 204);
  },
);

export default idpRoutes;
