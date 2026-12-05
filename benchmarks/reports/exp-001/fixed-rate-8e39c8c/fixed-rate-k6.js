import { options as baseOptions } from "/experiment/experiments/exp-001/load.k6.js";
export { default, handleSummary } from "/experiment/experiments/exp-001/load.k6.js";
export { setup, teardown } from "/window-k6.js";

const rate = Number(__ENV.EXP_RATE);
if (!Number.isSafeInteger(rate) || rate <= 0) throw new Error("EXP_RATE must be a positive integer");

export const options = {
  ...baseOptions,
  scenarios: {
    requests: {
      executor: "constant-arrival-rate",
      rate,
      timeUnit: "1s",
      duration: __ENV.EXP_DURATION,
      preAllocatedVUs: 512,
      maxVUs: 512,
      gracefulStop: "4s",
    },
  },
};
