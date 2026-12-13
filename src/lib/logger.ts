import pino from "pino";

// JSON to stdout → `docker logs` (docs/plan/08-deployment.md, Observability).
export const logger = pino();
