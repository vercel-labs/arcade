import { consoleSink } from './sink.ts';
import { rateLimiterFromEnv } from './rate-limit.ts';
import type { IngestDeps } from './ingest.ts';

// Built once per instance from env. Limits are generous per-IP (shared egress:
// NAT/CI/mobile) with a tighter per-playerKey cap.
export function makeDeps(): IngestDeps {
  return {
    sink: consoleSink,
    rateLimiter: rateLimiterFromEnv({ limit: 300, windowSec: 60 }),
    perKeyLimiter: rateLimiterFromEnv({ limit: 60, windowSec: 60 }),
  };
}
