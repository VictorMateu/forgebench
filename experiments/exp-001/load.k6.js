import http from "k6/http";
import { Counter } from "k6/metrics";

const workload = JSON.parse(open("./workloads.json"))[__ENV.EXP_WORKLOAD];
const expected = http.expectedStatuses(workload.status);
const vus = Number(__ENV.EXP_VUS);
const executor = __ENV.EXP_ITERATIONS
  ? { executor: "shared-iterations", vus, iterations: Number(__ENV.EXP_ITERATIONS), maxDuration: "10s" }
  : { executor: "constant-vus", vus, duration: __ENV.EXP_DURATION };

export const options = {
  scenarios: { requests: { ...executor, gracefulStop: "4s" } },
  noConnectionReuse: false,
  noVUConnectionReuse: false,
  discardResponseBodies: true,
  maxRedirects: 0,
  summaryTrendStats: ["count", "p(50)", "p(95)", "p(99)"],
  thresholds: { http_req_failed: ["rate==0"] },
};

const transport = new Counter("transport_failures");
const unexpected = new Counter("unexpected_statuses");
const timeouts = new Counter("request_timeouts");

export default function run() {
  const response = http.request(workload.method, __ENV.EXP_BASE_URL + workload.path, workload.body ?? null, {
    headers: workload.body ? { "Content-Type": "application/json" } : {},
    responseCallback: expected,
    timeout: "3s",
  });
  if (response.status === 0) {
    transport.add(1);
    if (response.error_code === 1050) timeouts.add(1);
  } else if (response.status !== workload.status) {
    unexpected.add(1);
  }
}

export function handleSummary(data) {
  return { [__ENV.EXP_SUMMARY]: JSON.stringify(data) + "\n" };
}
