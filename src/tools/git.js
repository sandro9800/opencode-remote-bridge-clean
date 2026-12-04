import { z } from "zod";
import { opencodeRequest } from "../lib/opencode.js";
import { output } from "../lib/output.js";
export function registerGitTools(server) {
  server.registerTool("git_status",{description:"Get Git repository status through OpenCode.",inputSchema:{directory:z.string().optional(),workspace:z.string().optional()}},async({directory,workspace})=>{const p=new URLSearchParams();if(directory)p.set("directory",directory);if(workspace)p.set("workspace",workspace);const q=p.toString();return output(await opencodeRequest(`/vcs/status${q?`?${q}`:""}`));});
  server.registerTool("git_diff",{description:"Get Git changes or branch differences through OpenCode.",inputSchema:{mode:z.enum(["git","branch"]),context:z.number().int().min(0).optional(),directory:z.string().optional(),workspace:z.string().optional()}},async({mode,context,directory,workspace})=>{const p=new URLSearchParams({mode});if(context!==undefined)p.set("context",String(context));if(directory)p.set("directory",directory);if(workspace)p.set("workspace",workspace);return output(await opencodeRequest(`/vcs/diff?${p.toString()}`));});
}
