---
name: mcp-server-engineering
description: Design, build, and harden Model Context Protocol (MCP) servers in TypeScript or Python (stdio and Streamable HTTP, strict schemas, stdout hygiene, auth/SSRF guards, and MCP Inspector verification). Use when creating or debugging an MCP server.
---

# MCP Server Engineering

Build deterministic, schema-validated, least-privilege MCP servers whose tools, resources, and prompts fail cleanly without corrupting transport framing.

## 1. Transport & Stdout Hygiene
- **Stdio transport**: `stdout` is exclusively reserved for newline-delimited JSON-RPC frames. **Never** call `console.log`, `print()`, or third-party loggers targeting `stdout` — route all diagnostics to `stderr` (`console.error` / `sys.stderr`).
- **Streamable HTTP transport**: bind `127.0.0.1` for local servers; require explicit `Origin` header validation (DNS-rebinding protection) and bearer/OAuth authentication for any non-loopback or multi-user deployment.
- Enforce explicit per-call timeouts (`AbortSignal.timeout` / `asyncio.wait_for`) and cap response payload size (truncate or paginate large outputs with cursor + summary).

## 2. Tool Design & Schema Discipline
- Keep tool surfaces narrow and task-oriented (prefer 5 focused tools over 40 raw 1:1 REST wrappers).
- Declare strict input schemas (`zod` / `pydantic`) with bounded enums, `min`/`max` limits, and clear parameter descriptions. Never accept arbitrary shell strings or raw SQL from the model.
- Return domain/validation errors as MCP tool results with `isError: true` and actionable remediation text so the model can recover; reserve JSON-RPC protocol errors for malformed requests or unknown tools.
- Safe TypeScript handler pattern:

```ts
server.registerTool(
  'read_repo_file',
  {
    description: 'Read a UTF-8 file inside the workspace root.',
    inputSchema: { path: z.string().min(1).max(260), maxLines: z.number().int().min(1).max(400).default(200) },
    annotations: { readOnlyHint: true },
  },
  async ({ path: relPath, maxLines }) => {
    const resolved = path.resolve(WORKSPACE_ROOT, relPath);
    if (!resolved.startsWith(WORKSPACE_ROOT + path.sep)) {
      return { isError: true, content: [{ type: 'text', text: 'Access denied: path escapes workspace root.' }] };
    }
    const lines = (await fs.readFile(resolved, 'utf8')).split(/\r?\n/).slice(0, maxLines);
    return { content: [{ type: 'text', text: lines.join('\n') }] };
  }
);
```

## 3. Security Boundaries
- Canonicalize file paths (`fs.realpath` + prefix check with trailing separator) to block `../` and symlink traversal.
- Validate outbound URLs against SSRF (block loopback, RFC1918, and link-local metadata `169.254.169.254`) before fetching.
- Annotate tools accurately (`readOnlyHint`, `destructiveHint`, `idempotentHint`) and never embed secrets in tool descriptions, errors, or resource URIs.

## Pitfalls
- **Silent protocol corruption**: a single stray `console.log("starting...")` or dotenv banner on `stdout` breaks stdio handshake in Claude/Codex/T3 clients.
- **Unbounded tool output**: dumping megabytes of raw JSON/logs blows the client context window; paginate or summarize at the server boundary.
- **Dynamic tool list churn**: mutating registered tools mid-session without `notifications/tools/list_changed` leaves clients with stale schemas and breaks prompt caching.
- **Synchronous blocking on stdio loop**: heavy sync work stalls `ping` / cancellation notifications.

## Verification
- Smoke-test JSON-RPC handshake (`initialize` -> `tools/list` -> `tools/call`) with an automated client test or `@modelcontextprotocol/inspector`.
- Test both valid inputs and adversarial cases (path traversal `../../etc/passwd`, oversized limits, malformed args returning `isError: true`).
- Confirm `stdout` emits only valid JSON-RPC lines during stdio runs.
