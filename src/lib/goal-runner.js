import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";
import { opencodeRequest } from "./opencode.js";

const storeDir = path.join(config.projectRoot, ".goal-runner");
const storeFile = path.join(storeDir, "goals.json");
const active = new Map();

async function readStore() {
  try { return JSON.parse(await fs.readFile(storeFile, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return {}; throw error; }
}
async function writeStore(data) {
  await fs.mkdir(storeDir, { recursive: true, mode: 0o700 });
  const temp = storeFile + ".tmp";
  await fs.writeFile(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
  await fs.rename(temp, storeFile);
}
async function save(goal) {
  const all = await readStore();
  all[goal.id] = goal;
  await writeStore(all);
}
function messageText(value) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  if (typeof value.text === "string") return value.text;
  if (Array.isArray(value.parts)) return value.parts.map(messageText).filter(Boolean).join("\n");
  if (Array.isArray(value.content)) return value.content.map(messageText).filter(Boolean).join("\n");
  if (value.message) return messageText(value.message);
  return "";
}
function parseJson(text) {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  try { return JSON.parse(cleaned); } catch {}
  const start = cleaned.indexOf("{"), end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch {}
  }
  throw new Error("AI response was not valid JSON. Try another model or inspect the session.");
}
export async function listGoalModels() {
  const result = await opencodeRequest("/provider");
  const models = [];
  const catalog = result.models || {};
  for (const [providerID, entries] of Object.entries(catalog)) {
    for (const [modelID, model] of Object.entries(entries || {})) {
      models.push({
        providerID,
        modelID,
        name: model.name || modelID,
        context: model.limit?.context,
        tool_call: model.tool_call,
        reasoning: model.reasoning
      });
    }
  }
  return { providers: result.all || [], connected: result.connected || [], defaults: result.default || [], models };
}
function chooseModel(catalog, requested, role) {
  if (requested && requested !== "auto") {
    const [providerID, ...rest] = requested.split("/");
    const modelID = rest.join("/");
    if (!providerID || !modelID || !catalog.models.some(m => m.providerID === providerID && m.modelID === modelID)) {
      throw new Error(`Model "${requested}" is not in the connected OpenCode catalog. Use list_goal_models first.`);
    }
    return { providerID, modelID };
  }
  const scored = catalog.models.map(m => {
    const id = (m.modelID + " " + m.name).toLowerCase();
    let score = 0;
    if (m.tool_call) score += 4;
    if (m.reasoning) score += role === "orchestrator" || role === "reviewer" ? 5 : 1;
    if (/opus|sonnet|gpt-5|gemini-2\.5|deepseek-r1|nemotron/.test(id)) score += role === "orchestrator" ? 5 : 2;
    if (/coder|code|deepseek-v3|qwen.*coder|codestral/.test(id)) score += role === "worker" ? 7 : 1;
    if (/haiku|flash|mini|small|fast/.test(id)) score += role === "worker" ? 1 : 2;
    return { model: m, score };
  }).sort((a,b) => b.score - a.score);
  if (!scored.length) throw new Error("No connected OpenCode models found. Configure a provider first.");
  const selected = scored[0].model;
  return { providerID: selected.providerID, modelID: selected.modelID };
}
async function createSession(title, directory) {
  const result = await opencodeRequest(`/session${directory ? `?directory=${encodeURIComponent(directory)}` : ""}`, {
    method: "POST", body: JSON.stringify({ title })
  });
  const id = result.id || result.sessionID;
  if (!id) throw new Error("OpenCode did not return a session ID.");
  return id;
}
async function ask(sessionID, prompt, model, directory) {
  const query = directory ? `?directory=${encodeURIComponent(directory)}` : "";
  const result = await opencodeRequest(`/session/${encodeURIComponent(sessionID)}/message${query}`, {
    method: "POST",
    body: JSON.stringify({ model, parts: [{ type: "text", text: prompt }] })
  });
  const text = messageText(result);
  if (!text) throw new Error("OpenCode returned an empty assistant response.");
  return text;
}
async function waitIfPaused(goal) {
  while (goal.status === "paused" && !goal.cancelRequested) {
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  if (goal.cancelRequested) throw new Error("Goal cancelled by user.");
}
async function execute(goal) {
  const catalog = await listGoalModels();
  const orchestratorModel = chooseModel(catalog, goal.models.orchestrator, "orchestrator");
  const workerModel = chooseModel(catalog, goal.models.worker, "worker");
  const reviewerModel = chooseModel(catalog, goal.models.reviewer, "reviewer");
  goal.selectedModels = { orchestrator: orchestratorModel, worker: workerModel, reviewer: reviewerModel };
  goal.status = "running";
  goal.updatedAt = new Date().toISOString();
  await save(goal);

  const orchestrator = await createSession(`Goal planner: ${goal.goal.slice(0, 70)}`, goal.directory);
  const worker = await createSession(`Goal worker: ${goal.goal.slice(0, 70)}`, goal.directory);
  const reviewer = await createSession(`Goal reviewer: ${goal.goal.slice(0, 70)}`, goal.directory);
  goal.sessions = { orchestrator, worker, reviewer };
  await save(goal);

  let review = "No work has been performed yet.";
  for (let iteration = 1; iteration <= goal.maxIterations; iteration++) {
    await waitIfPaused(goal);
    goal.iteration = iteration;
    goal.updatedAt = new Date().toISOString();
    goal.currentStep = "Planning next task";
    await save(goal);

    const planText = await ask(orchestrator,
      `You are the autonomous project orchestrator. Original goal:\n${goal.goal}\n\nPrevious independent review:\n${review}\n\nReturn ONLY JSON: {"complete":boolean,"task":"one concrete next task for the coding worker","reason":"brief reasoning","acceptance_criteria":["..."]}. If the goal is genuinely complete and verified, set complete=true. Never claim completion merely because the worker says so. If incomplete, task must be actionable.`,
      orchestratorModel, goal.directory);
    const plan = parseJson(planText);
    if (plan.complete === true) {
      goal.status = "completed";
      goal.currentStep = "Goal marked complete by orchestrator after review";
      goal.completion = plan.reason || "Acceptance criteria reported complete.";
      break;
    }
    if (!plan.task || typeof plan.task !== "string") throw new Error("Orchestrator did not provide a valid next task.");
    goal.currentStep = plan.task;
    goal.lastPlan = plan;
    await save(goal);

    await waitIfPaused(goal);
    const workerResult = await ask(worker,
      `Work toward this original goal:\n${goal.goal}\n\nCurrent task:\n${plan.task}\n\nAcceptance criteria:\n${(plan.acceptance_criteria || []).join("\n- ")}\n\nExecute the task in the project. Use available OpenCode tools, configured skills and agents. Run relevant tests. Do not claim work you did not perform. Report changed files, commands/tests and remaining issues.`,
      workerModel, goal.directory);
    goal.lastWorkerResult = workerResult.slice(0, 12000);
    goal.currentStep = "Independent review";
    await save(goal);

    review = await ask(reviewer,
      `Independently review progress toward this original goal:\n${goal.goal}\n\nTask assigned:\n${plan.task}\n\nWorker report:\n${workerResult}\n\nInspect the actual project state and run checks where appropriate. Do not trust the worker's claims without verification. Return ONLY JSON: {"complete":boolean,"findings":["..."],"next_actions":["..."]}. Set complete=true only if the entire original goal is satisfied and verified. Otherwise state concrete remaining work.`,
      reviewerModel, goal.directory);
    const verdict = parseJson(review);
    goal.lastReview = verdict;
    goal.updatedAt = new Date().toISOString();
    await save(goal);
    if (verdict.complete === true) {
      goal.status = "completed";
      goal.completion = "Independent reviewer verified the goal is complete.";
      break;
    }
    if (iteration === goal.maxIterations) {
      goal.status = "iteration_limit";
      goal.currentStep = "Maximum iterations reached; goal needs further work";
    }
  }
}
export async function startGoal(input) {
  const goal = {
    id: randomUUID(), goal: input.goal, directory: input.directory || undefined,
    maxIterations: input.maxIterations || 20, models: {
      orchestrator: input.orchestratorModel || "auto",
      worker: input.workerModel || "auto",
      reviewer: input.reviewerModel || "auto"
    },
    status: "queued", iteration: 0, currentStep: "Queued", createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(), sessions: {}, events: []
  };
  await save(goal);
  const task = execute(goal).catch(async error => {
    goal.status = goal.cancelRequested ? "cancelled" : "failed";
    goal.error = error.message;
    goal.updatedAt = new Date().toISOString();
    await save(goal).catch(() => {});
  }).finally(() => active.delete(goal.id));
  active.set(goal.id, { goal, task });
  return goal;
}
export async function getGoal(id) {
  const all = await readStore();
  return all[id] || null;
}
export async function listGoals() {
  const all = await readStore();
  return Object.values(all).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0,50);
}
export async function controlGoal(id, action) {
  const running = active.get(id);
  const goal = running?.goal || await getGoal(id);
  if (!goal) throw new Error("Goal not found.");
  if (["completed","failed","cancelled","iteration_limit"].includes(goal.status)) throw new Error("Goal is already terminal.");
  if (action === "pause") goal.status = "paused";
  else if (action === "resume") { goal.status = "running"; }
  else if (action === "cancel") { goal.cancelRequested = true; goal.status = "cancelling"; }
  goal.updatedAt = new Date().toISOString();
  await save(goal);
  if (action === "resume" && !running) {
    const restarted = execute(goal).catch(async error => {
      goal.status = goal.cancelRequested ? "cancelled" : "failed";
      goal.error = error.message;
      await save(goal).catch(() => {});
    }).finally(() => active.delete(id));
    active.set(id, { goal, task: restarted });
  }
  return goal;
}
