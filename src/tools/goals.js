import { z } from "zod";
import { controlGoal, getGoal, listGoalModels, listGoals, startGoal } from "../lib/goal-runner.js";
import { output } from "../lib/output.js";

export function registerGoalTools(server) {
  server.registerTool("list_goal_models", {
    description: "List providers and models currently configured in OpenCode. Includes cloud, local and custom providers such as NVIDIA NIM when configured.",
    inputSchema: {}
  }, async () => output(await listGoalModels()));

  server.registerTool("start_goal", {
    description: "Start a persistent autonomous goal. An orchestrator plans tasks, an OpenCode worker executes them, and an independent reviewer checks progress. The run continues asynchronously until verified complete, cancelled, failed, or the iteration limit is reached.",
    inputSchema: {
      goal: z.string().min(10).max(12000),
      directory: z.string().optional(),
      maxIterations: z.number().int().min(1).max(100).default(20),
      orchestratorModel: z.string().default("auto"),
      workerModel: z.string().default("auto"),
      reviewerModel: z.string().default("auto")
    }
  }, async (args) => output(await startGoal(args)));

  server.registerTool("get_goal_status", {
    description: "Get the persistent status, current task, selected models, sessions, last review and errors for an autonomous goal.",
    inputSchema: { goalID: z.string().uuid() }
  }, async ({ goalID }) => {
    const goal = await getGoal(goalID);
    if (!goal) throw new Error("Goal not found.");
    return output(goal);
  });

  server.registerTool("list_goals", {
    description: "List the most recent autonomous goals and their statuses.",
    inputSchema: {}
  }, async () => output(await listGoals()));

  server.registerTool("control_goal", {
    description: "Pause, resume or cancel an autonomous goal.",
    inputSchema: { goalID: z.string().uuid(), action: z.enum(["pause","resume","cancel"]) }
  }, async ({ goalID, action }) => output(await controlGoal(goalID, action)));
}
