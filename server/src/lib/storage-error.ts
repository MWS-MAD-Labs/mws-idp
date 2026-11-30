export class StorageUnavailableError extends Error {
  constructor(message = "Document storage is temporarily unavailable") {
    super(message);
    this.name = "StorageUnavailableError";
  }
}
