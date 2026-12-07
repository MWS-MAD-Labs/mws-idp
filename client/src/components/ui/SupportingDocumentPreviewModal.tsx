import {
  Download,
  FileQuestion,
  ImageOff,
  LoaderCircle,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fileSize as formatFileSize } from "../../lib/idp";

type SupportingDocumentPreviewModalProps = {
  isOpen: boolean;
  fileUrl: string;
  fileName: string;
  fileType: string;
  fileSize?: number;
  onClose: () => void;
};

type PreviewKind = "pdf" | "image" | "unsupported";
type PreviewStatus = "loading" | "ready" | "error";

function getPreviewKind(fileName: string, fileType: string): PreviewKind {
  const mimeType = fileType.split(";", 1)[0].trim().toLowerCase();
  const extension = fileName.split(".").pop()?.toLowerCase();

  if (mimeType === "application/pdf" || extension === "pdf") return "pdf";
  if (
    ["image/jpeg", "image/jpg", "image/png"].includes(mimeType) ||
    ["jpg", "jpeg", "png"].includes(extension ?? "")
  ) {
    return "image";
  }
  return "unsupported";
}

function DocumentPreviewBody({
  fileUrl,
  fileName,
  fileDetails,
  previewKind,
}: {
  fileUrl: string;
  fileName: string;
  fileDetails: string;
  previewKind: PreviewKind;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<PreviewStatus>(fileUrl ? "loading" : "error");

  useEffect(() => {
    if (previewKind === "unsupported" || !fileUrl) return;

    const controller = new AbortController();
    let objectUrl: string | null = null;

    void fetch(fileUrl, {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("preview_failed");
        return response.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl(objectUrl);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setStatus("error");
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileUrl, previewKind]);

  return (
    <div className="relative grid min-h-0 flex-1 place-items-center overflow-auto bg-stone-950 p-4 sm:p-6">
      {previewKind === "unsupported" ? (
        <div className="w-full max-w-md rounded-2xl bg-white p-6 text-center sm:p-8">
          <span className="mx-auto grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <FileQuestion aria-hidden="true" className="size-6" />
          </span>
          <h3 className="mt-5 text-base font-semibold text-stone-950">Preview not available</h3>
          <p className="mt-2 break-words text-sm font-medium text-stone-800">{fileName}</p>
          <p className="mt-1 text-sm text-stone-500">{fileDetails}</p>
          <p className="mt-4 text-sm leading-6 text-stone-600">
            This file format cannot be displayed here. Download it to open it in a compatible application.
          </p>
          <a
            href={fileUrl}
            download={fileName || undefined}
            className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Download aria-hidden="true" className="size-4" />
            Download file
          </a>
        </div>
      ) : status === "loading" ? (
        <div className="text-center text-sm text-white" aria-live="polite">
          <LoaderCircle aria-hidden="true" className="mx-auto mb-3 size-6 animate-spin text-brand-300" />
          Loading document preview…
        </div>
      ) : status === "error" || !previewUrl ? (
        <div className="max-w-sm text-center text-white" role="alert">
          <ImageOff aria-hidden="true" className="mx-auto size-8 text-stone-400" />
          <h3 className="mt-4 font-semibold">Preview could not be loaded</h3>
          <p className="mt-2 text-sm leading-6 text-stone-300">
            The file may be unavailable or your access may have changed. You can still try the Download button above.
          </p>
        </div>
      ) : previewKind === "pdf" ? (
        <iframe
          src={previewUrl}
          title={`Preview ${fileName}`}
          tabIndex={-1}
          className="h-full min-h-[28rem] w-full max-w-5xl rounded-xl border-0 bg-white sm:min-h-0"
        />
      ) : (
        <img
          src={previewUrl}
          alt={`Preview ${fileName}`}
          className="max-h-full max-w-full object-contain"
        />
      )}
    </div>
  );
}

export default function SupportingDocumentPreviewModal({
  isOpen,
  fileUrl,
  fileName,
  fileType,
  fileSize,
  onClose,
}: SupportingDocumentPreviewModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const previewKind = getPreviewKind(fileName, fileType);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusFrame = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const focusableElements = dialogRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusableElements?.length) return;

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [isOpen]);

  if (!isOpen || typeof document === "undefined") return null;

  const fileDetails = [
    fileType || "Unknown file type",
    typeof fileSize === "number" ? formatFileSize(fileSize) : null,
  ].filter(Boolean).join(" · ");

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center sm:p-6 lg:p-8">
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => onCloseRef.current()}
        className="absolute inset-0 cursor-default bg-stone-950/70"
      />
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-stone-950 shadow-2xl sm:h-[min(92dvh,56rem)] sm:max-w-6xl sm:rounded-2xl"
      >
        <header className="relative z-10 flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/40 bg-white/85 px-4 py-3 backdrop-blur-md sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="truncate text-sm font-semibold text-stone-950 sm:text-base">
              {fileName || "Supporting document"}
            </h2>
            <p id={descriptionId} className="mt-0.5 truncate text-xs text-stone-600">
              {fileDetails || "Document preview"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={fileUrl}
              download={fileName || undefined}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 sm:px-4"
            >
              <Download aria-hidden="true" className="size-4" />
              Download
            </a>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => onCloseRef.current()}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand-700 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 sm:px-4"
            >
              <X aria-hidden="true" className="size-4" />
              Close
            </button>
          </div>
        </header>

        <DocumentPreviewBody
          key={`${fileUrl}:${fileType}:${fileName}`}
          fileUrl={fileUrl}
          fileName={fileName}
          fileDetails={fileDetails}
          previewKind={previewKind}
        />
      </section>
    </div>,
    document.body,
  );
}
