export { default, options, handleSummary } from "/experiment/experiments/exp-001/load.k6.js";

export function setup() {
  console.log("FORGEBENCH_WINDOW_START " + Date.now());
}

export function teardown() {
  console.log("FORGEBENCH_WINDOW_END " + Date.now());
}
