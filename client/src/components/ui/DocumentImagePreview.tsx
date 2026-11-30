import { ImageOff, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { apiUrl } from "../../lib/api";
import type { IdpDocument } from "../../lib/idp";

type PreviewSource =
  | { file: File; document?: never }
  | { file?: never; document: IdpDocument };

export default function DocumentImagePreview(source: PreviewSource) {
  const mimeType = source.file?.type ?? source.document?.mimeType;
  const name = source.file?.name ?? source.document?.originalName ?? "image";
  const [url, setUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (!mimeType?.startsWith("image/")) return;
    const controller = new AbortController();
    let objectUrl: string | null = null;

    void (async () => {
      try {
        const blob = source.file
          ? source.file
          : await fetch(apiUrl(source.document.downloadUrl), {
              credentials: "include",
              cache: "no-store",
              signal: controller.signal,
            }).then((response) => {
              if (!response.ok) throw new Error("preview_failed");
              return response.blob();
            });
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
        setStatus("ready");
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setStatus("error");
      }
    })();

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [mimeType, source.document, source.file]);

  if (!mimeType?.startsWith("image/")) return null;

  return (
    <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-stone-200 bg-stone-50">
      {status === "loading" ? (
        <LoaderCircle aria-label={`Loading preview for ${name}`} className="size-4 animate-spin text-brand-700" />
      ) : status === "error" || !url ? (
        <ImageOff aria-label={`Preview unavailable for ${name}`} className="size-5 text-stone-400" />
      ) : (
        <img src={url} alt={`Preview ${name}`} className="size-full object-cover" />
      )}
    </div>
  );
}
