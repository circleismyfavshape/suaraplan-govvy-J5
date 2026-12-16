import { forward } from "../lib/gateway";

export function POST(request: Request) {
  return forward(request, "feedback");
}
