import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createKogenticClient } from '../src/client.js';
import { mapApiError, assertApiKeyFormat } from '../src/errors.js';
import { TOOL_NAMES } from '../src/tools.js';
import { createServer } from '../src/server.js';

const API_KEY = 'kg_live_test_secret_key_do_not_log';
const PROJECT = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const TASK = 'bbbbbbbbbbbbbbbbbbbbbbbb';

function listen(handler) {
  const server = createHttpServer(handler);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

describe('MCP client', () => {
  it('rejects keys with whitespace or newlines before any request', () => {
    assert.throws(() => assertApiKeyFormat('kg_live_abc\n'), /not a valid/);
    assert.throws(() => assertApiKeyFormat('kg_live_abc def'), /not a valid/);
    assert.throws(
      () => createKogenticClient({ apiKey: `${API_KEY}\n`, baseUrl: 'http://127.0.0.1:9' }),
      /not a valid/
    );
  });

  it('passes the bearer key and never includes it in mapped errors', async () => {
    const seen = [];
    const { server, baseUrl } = await listen((req, res) => {
      seen.push(req.headers.authorization);
      if (req.url === '/api/v1/tasks' && req.method === 'POST') {
        res.writeHead(202, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ success: true, task_id: TASK, status: 'queued' }));
        return;
      }
      const status = Number((req.url.match(/([0-9]{3})$/) || [])[1] || 500);
      res.writeHead(status, { 'content-type': 'application/json', 'retry-after': '12' });
      res.end(JSON.stringify({ success: false, message: `failed ${API_KEY}` }));
    });

    try {
      const client = createKogenticClient({ apiKey: API_KEY, baseUrl });
      const created = await client.createTask({
        project_id: PROJECT,
        title: 'Add docs',
        instructions: 'Document the API',
      });
      assert.equal(created.task_id, TASK);
      assert.equal(seen[0], `Bearer ${API_KEY}`);

      await assert.rejects(async () => client.getRunStatus('../tasks'), /24-character id/);

      for (const status of [401, 403, 404, 409, 429]) {
        const id = `${'c'.repeat(21)}${String(status)}`;
        await assert.rejects(
          async () => client.getRunStatus(id),
          (error) => {
            assert.equal(error.status, status);
            assert.match(error.message, new RegExp(mapApiError(status, {}, '12').split(':')[0]));
            assert.equal(error.message.includes(API_KEY), false);
            if (status === 429) assert.match(error.message, /Retry-After: 12/);
            return true;
          }
        );
      }
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('registers only the public product tools', () => {
    const client = {
      listProjects: async () => ({ projects: [] }),
      createTask: async () => ({}),
      createRemediationRun: async () => ({}),
      getRunStatus: async () => ({}),
      listRuns: async () => ({}),
      cancelRun: async () => ({}),
    };
    const server = createServer({ client });
    assert.equal(typeof server.registerTool, 'function');
    assert.deepEqual(TOOL_NAMES.includes('create_task'), true);
    assert.equal(TOOL_NAMES.some((name) => /planner|lint|admin/i.test(name)), false);
  });

  it('lists tools over stdio with the real SDK', async () => {
    const entry = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/index.js');
    const child = spawn(process.execPath, [entry], {
      env: {
        ...process.env,
        KOGENTIC_API_KEY: API_KEY,
        KOGENTIC_API_BASE_URL: 'http://127.0.0.1:9',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const pending = new Map();
    let buffer = '';
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        const message = JSON.parse(line);
        if (message.id != null && pending.has(message.id)) {
          pending.get(message.id)(message);
          pending.delete(message.id);
        }
      }
    });

    function rpc(id, method, params) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 5000);
        pending.set(id, (message) => {
          clearTimeout(timer);
          resolve(message);
        });
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      });
    }

    try {
      const initialized = await rpc(1, 'initialize', {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'kogentic-test', version: '0.0.1' },
      });
      assert.equal(initialized.result.serverInfo.name, 'kogentic');
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
      const listed = await rpc(2, 'tools/list', {});
      const names = (listed.result.tools || []).map((tool) => tool.name).sort();
      assert.deepEqual(names, [...TOOL_NAMES].sort());
      const create = listed.result.tools.find((tool) => tool.name === 'create_task');
      assert.match(create.description, /unless automatic starts are enabled/);
      assert.match(create.description, /does not merge/);
    } finally {
      child.kill();
    }
  });
});
