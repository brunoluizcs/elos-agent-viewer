/** Cast index wrapped across the character theme's variants. */
export function variantIndex(
  actorId: string,
  orderedActorIds: readonly string[],
  variantCount: number,
): number {
  if (variantCount < 1) {
    return 0;
  }
  const index = orderedActorIds.indexOf(actorId);
  if (index < 0) {
    return 0;
  }
  return index % variantCount;
}
