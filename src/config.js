import path from "node:path";
import { fileURLToPath } from "node:url";
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const config = {
  projectRoot,
  host: process.env.BRIDGE_HOST || "127.0.0.1",
  port: Number.parseInt(process.env.BRIDGE_PORT || "8787", 10),
  opencodeUrl: (process.env.OPENCODE_URL || "http://127.0.0.1:4096").replace(/\/$/, ""),
  tokenFile: path.resolve(projectRoot, process.env.BRIDGE_TOKEN_FILE || ".bridge-token")
};
if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error("BRIDGE_PORT must be a valid TCP port.");
