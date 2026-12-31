import { z } from 'zod';
import { redactSecret } from './errors.js';

export const TOOL_NAMES = [
  'list_projects',
  'create_task',
  'create_remediation_run',
  'get_run_status',
  'list_runs',
  'cancel_run',
];

function textResult(payload) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
  };
}

function errorResult(error) {
  return {
    isError: true,
    content: [{ type: 'text', text: redactSecret(error.message || 'Kogentic request failed', process.env.KOGENTIC_API_KEY) }],
  };
}

export function registerTools(server, client) {
  server.registerTool(
    'list_projects',
    {
      description: 'List Kogentic projects available to this API key.',
      inputSchema: z.object({}),
    },
    async () => {
      try {
        return textResult(await client.listProjects());
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    'create_task',
    {
      description: 'Create a coding or fix task. The task stays queued unless automatic starts are enabled. When they are enabled, Kogentic starts work on the task and can open a draft pull request, unless an approval gate is configured. Kogentic does not merge the pull request.',
      inputSchema: z.object({
        project_id: z.string().regex(/^[a-fA-F0-9]{24}$/).describe('Project id'),
        title: z.string().max(200).describe('Short task title'),
        instructions: z.string().max(16000).describe('What Kogentic should change or fix'),
        mode: z.enum(['code', 'fix']).optional().describe('code for a coding task, fix for a repair'),
        base_branch: z.string().max(200).optional(),
      }),
    },
    async (input) => {
      try {
        return textResult(await client.createTask(input));
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    'create_remediation_run',
    {
      description: 'Open a remediation task for a production alert. The task stays queued unless automatic starts are enabled. When they are enabled, it starts automatically unless the account or project requires approval for that severity. The result is a draft pull request, which Kogentic does not merge.',
      inputSchema: z.object({
        project_id: z.string().regex(/^[a-fA-F0-9]{24}$/),
        source: z.enum(['merdienz', 'tracenz', 'shieldenz', 'datadog', 'pagerduty', 'generic']),
        external_alert_id: z.string().max(200),
        title: z.string().max(200),
        summary: z.string().max(2000).optional(),
        severity: z.string().max(40).optional(),
      }),
    },
    async (input) => {
      try {
        return textResult(await client.createRemediationRun(input));
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    'get_run_status',
    {
      description: 'Get the public status and summary of a task or run.',
      inputSchema: z.object({
        task_id: z.string().regex(/^[a-fA-F0-9]{24}$/).describe('Task or run id'),
      }),
    },
    async ({ task_id }) => {
      try {
        return textResult(await client.getRunStatus(task_id));
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    'list_runs',
    {
      description: 'List tasks and runs for this account.',
      inputSchema: z.object({
        project_id: z.string().regex(/^[a-fA-F0-9]{24}$/).optional(),
        status: z.string().max(40).optional(),
        limit: z.number().int().min(1).max(100).optional(),
        cursor: z.string().max(200).optional(),
      }),
    },
    async (input) => {
      try {
        return textResult(await client.listRuns(input));
      } catch (error) {
        return errorResult(error);
      }
    }
  );

  server.registerTool(
    'cancel_run',
    {
      description: 'Cancel a queued or running task. This does not stop an in-flight run. If that run still produces a verified pull request, it may bill once. Returns a conflict if a draft pull request already exists.',
      inputSchema: z.object({
        task_id: z.string().regex(/^[a-fA-F0-9]{24}$/),
        reason: z.string().max(500).optional(),
      }),
    },
    async ({ task_id, reason }) => {
      try {
        return textResult(await client.cancelRun(task_id, reason));
      } catch (error) {
        return errorResult(error);
      }
    }
  );
}
