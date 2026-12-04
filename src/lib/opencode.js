import { config } from "../config.js";
export async function opencodeRequest(endpoint, options = {}) {
  const response = await fetch(`${config.opencodeUrl}${endpoint}`, {...options, headers: {"Content-Type":"application/json", ...(options.headers || {})}});
  const body = await response.text();
  if (!response.ok) throw new Error(`OpenCode API ${response.status}: ${body}`);
  if (!body) return {success:true};
  try { return JSON.parse(body); } catch { return body; }
}
export function queryString({directory, workspace} = {}) {
  const params = new URLSearchParams();
  if (directory) params.set("directory", directory);
  if (workspace) params.set("workspace", workspace);
  const query = params.toString();
  return query ? `?${query}` : "";
}
export function sessionPath(sessionID, endpoint, options = {}) {
  if (!/^ses[A-Za-z0-9_-]+$/.test(sessionID)) throw new Error("Invalid session ID");
  return `/session/${encodeURIComponent(sessionID)}/${endpoint}${queryString(options)}`;
}
