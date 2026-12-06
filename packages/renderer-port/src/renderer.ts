export type SceneChange = {
  readonly sceneId: string;
};

export type Renderer = {
  render(change: SceneChange): void;
};
