import fs from "node:fs";
import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { config } from "./config.js";
import { createAuthentication } from "./middleware/authentication.js";
import { registerOpenCodeTools } from "./tools/opencode.js";
import { registerFilesystemTools } from "./tools/filesystem.js";
import { registerTerminalTools } from "./tools/terminal.js";
import { registerGitTools } from "./tools/git.js";
import { registerGoalTools } from "./tools/goals.js";
if (!fs.existsSync(config.tokenFile)) { console.error(`Missing bridge token: ${config.tokenFile}`); console.error("Run ./scripts/install.sh before starting the bridge."); process.exit(1); }
const authenticate=createAuthentication(fs.readFileSync(config.tokenFile,"utf8").trim());
const app=express();app.use(express.json({limit:"10mb"}));app.use("/mcp",authenticate);
app.post("/mcp",async(req,res)=>{const server=new McpServer({name:"opencode-remote-bridge",version:"0.4.0"});registerOpenCodeTools(server);registerFilesystemTools(server);registerTerminalTools(server);registerGitTools(server);registerGoalTools(server);const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});res.on("close",()=>{transport.close();server.close();});try{await server.connect(transport);await transport.handleRequest(req,res,req.body);}catch(error){console.error("MCP request error:",error);if(!res.headersSent)res.status(500).json({error:"MCP request failed"});}});
app.all("/mcp",(req,res)=>res.status(405).json({error:"Use POST for MCP requests"}));
app.listen(config.port,config.host,()=>{console.log(`OpenCode Remote Bridge v0.4.0 listening at http://${config.host}:${config.port}/mcp`);console.log("Registered tools: 22");console.log(`OpenCode API: ${config.opencodeUrl}`);});
