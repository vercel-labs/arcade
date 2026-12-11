import type { RecordKind } from './validation.ts';

export type DeliveryResult = 'ok' | 'downstream_error';

// The proxy's downstream. Kept behind this interface so the storage backend can change
// without touching request handling. A sink returns 'ok' only once the downstream has
// durably accepted the rows, so the handler can translate that into the client's
// delete-on-200 contract.
export interface Sink {
  deliver(kind: RecordKind, rows: unknown[]): Promise<DeliveryResult>;
}

// Acknowledges without forwarding, and logs only counts — never record contents, so
// payloads never reach the proxy's logs. Records are not stored anywhere, but published
// clients still post them, and a 200 lets them drop a record instead of retrying it.
export const consoleSink: Sink = {
  async deliver(kind, rows) {
    console.log(JSON.stringify({ event: 'telemetry_ingest', kind, count: rows.length }));
    return 'ok';
  },
};
