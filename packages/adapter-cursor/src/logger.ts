/** Notice from the adapter when a line is invalid or its type is not mapped. */
export type AdapterLogEvent =
  | { readonly reason: "invalid-json" }
  | { readonly reason: "unknown-type"; readonly sourceType: string };

/** Injected by callers. The adapter does not log on its own. */
export interface AdapterLogger {
  log(event: AdapterLogEvent): void;
}
