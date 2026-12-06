export type SceneStatus = "active" | "done" | "failed";

/** One actor's scene on the animation clock. Time fields are milliseconds. */
export type Scene = {
  readonly id: string;
  readonly actor: string;
  readonly scene: string;
  readonly targets: readonly string[];
  /** Animation-clock start, in milliseconds. */
  readonly startedAt: number;
  /** Minimum time the scene stays up, in milliseconds. */
  readonly minDuration: number;
  readonly status: SceneStatus;
  /** Domain event ids this snapshot was formed from. */
  readonly sourceEvents: readonly string[];
};

/** Full scene snapshot. Renderers upsert by `id`. */
export type SceneChange = Scene;

export type Renderer = {
  render(change: SceneChange): void;
};
