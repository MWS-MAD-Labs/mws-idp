import app from "./src/app";
import { serverPort } from "./src/lib/env";

export { app };

export default {
  port: serverPort(),
  fetch: app.fetch,
};
