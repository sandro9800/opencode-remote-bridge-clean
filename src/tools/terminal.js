import { z } from "zod";
import { opencodeRequest, sessionPath } from "../lib/opencode.js";
import { output } from "../lib/output.js";
export function registerTerminalTools(server) {
  server.registerTool("run_command",{description:"Execute a shell command through an OpenCode session. Commands run with OpenCode's configured permissions and may modify or delete data.",inputSchema:{sessionID:z.string(),command:z.string().min(1).max(20000),agent:z.string().default("build"),directory:z.string().optional(),workspace:z.string().optional()}},async({sessionID,command,agent,directory,workspace})=>output(await opencodeRequest(sessionPath(sessionID,"shell",{directory,workspace}),{method:"POST",body:JSON.stringify({agent,command})})));
}
