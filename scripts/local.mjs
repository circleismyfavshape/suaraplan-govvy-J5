import { once } from "node:events";
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";

const [, , command, ...args] = process.argv;
const mock = args[0] === "mock" || process.env.MOCK === "1";
if (args[0] === "mock") args.shift();
const api = spawn(
  process.platform === "win32" ? "python" : "python3",
  ["scripts/local_server.py"],
  {
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, MOCK: mock ? "1" : "0" },
  },
);
let next;
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  next?.kill();
  api.kill();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

try {
  const lines = createInterface({ input: api.stdout });
  const exited = once(api, "exit").then(([code, signal]) => {
    if (stopping || signal === "SIGINT" || signal === "SIGTERM") return [0];
    throw new Error(`Local Lambda adapter exited with code ${code}`);
  });
  const [port] = await Promise.race([once(lines, "line"), exited]);
  if (!port) process.exit(0);
  const webPort = process.env.PORT || (mock ? "8766" : process.env.LOCAL_SERVER_PORT || "8765");
  console.log(mock ? "Using mock model and in-memory counts" : "Using local Lambda with Bedrock");
  next = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", command, "--hostname", "127.0.0.1", ...args],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        PORT: webPort,
        SUARAPLAN_API_URL: `http://127.0.0.1:${port}`,
        SUARAPLAN_API_KEY: "",
      },
    },
  );
  const [code] = await Promise.race([once(next, "exit"), exited]);
  process.exitCode = code ?? 0;
} finally {
  stop();
}
