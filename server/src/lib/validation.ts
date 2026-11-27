import { zValidator as honoZodValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import { z } from "zod";

export function zValidator<
  Schema extends z.ZodType,
  Target extends keyof ValidationTargets,
>(target: Target, schema: Schema) {
  return honoZodValidator(target, schema, (result, context) => {
    if (!result.success) {
      return context.json(
        {
          error: {
            code: "validation_error",
            message: "Request validation failed",
            fields: z.flattenError(result.error).fieldErrors,
          },
        },
        422,
      );
    }
  });
}
