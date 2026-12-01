/**
 * Generates typed API paths/schemas from the API's exported OpenAPI document.
 * Source: OPENAPI_SOURCE (file path or URL), default: the sibling API repo's
 * `npm run openapi:export` output. The generator runs in an isolated npx
 * environment because it peers on TypeScript 5 while the app uses 6.
 */
import { execFileSync } from 'node:child_process';

const source = process.env.OPENAPI_SOURCE ?? '../magic-session-planner-api/openapi/openapi.json';
const output = 'src/api/generated/openapi.ts';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const run = (args) => execFileSync(npx, args, { stdio: 'inherit', shell: process.platform === 'win32' });

run(['--yes', 'openapi-typescript@7.13.0', source, '-o', output]);
run(['prettier', '--write', output]);
