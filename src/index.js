#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { createKogenticClient } from './client.js';
import { createServer } from './server.js';
import { redactSecret } from './errors.js';

function safeError(error) {
  const message = error && error.message ? error.message : 'MCP server failed';
  return redactSecret(message, process.env.KOGENTIC_API_KEY);
}

async function main() {
  const client = createKogenticClient();
  const server = createServer({ client });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error(safeError(error));
  process.exit(1);
});
