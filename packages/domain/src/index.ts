/** Stub domain event; Cursor-specific shapes belong in the adapter. */
export type DomainEvent = {
  readonly id: string;
  readonly kind: string;
  readonly at: number;
};
