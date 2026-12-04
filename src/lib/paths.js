import path from "node:path";
export function absolutePath(input) {
  if (!input || typeof input !== "string") throw new Error("A valid file path is required");
  return path.resolve("/", input);
}
