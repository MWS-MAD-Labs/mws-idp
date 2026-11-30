import {
  deleteGoogleDriveFile,
  ensureGoogleDriveFolder,
  putGoogleDriveFile,
} from "../lib/google-drive";

await ensureGoogleDriveFolder();

const testFile = new File(
  ["%PDF-1.7\n% MWS MyIDP Google Drive storage check\n"],
  "storage-check.pdf",
  { type: "application/pdf" },
);
const fileId = await putGoogleDriveFile(
  `storage-check-${crypto.randomUUID()}`,
  testFile,
);
await deleteGoogleDriveFile(fileId);

console.log("Google Drive upload and delete check: OK");
