import { McpServer } from '@modelcontextprotocol/server';
import { createKogenticClient } from './client.js';
import { registerTools } from './tools.js';

export function createServer(options = {}) {
  const server = new McpServer({
    name: 'kogentic',
    version: '0.1.0',
  });
  const client = options.client || createKogenticClient(options);
  registerTools(server, client);
  return server;
}
