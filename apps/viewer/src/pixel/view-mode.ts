export type ViewMode = "pixel" | "swimlane";

/** Parses `?view=`; missing and unknown values default to pixel. */
export function parseView(value: string | null | undefined): ViewMode {
  if (value === "swimlane") {
    return "swimlane";
  }
  return "pixel";
}
