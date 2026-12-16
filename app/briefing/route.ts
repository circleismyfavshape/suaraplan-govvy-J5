import { forward } from "../lib/gateway";

export function GET(request: Request) {
  return forward(request, "briefing");
}
