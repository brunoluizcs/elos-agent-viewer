import type { Scene } from "@agent-viewer/renderer-port";

type SceneDetailProps = {
  readonly scene: Scene | null;
};

export function SceneDetail({ scene }: SceneDetailProps) {
  return (
    <aside aria-label="Scene detail">
      {scene === null ? (
        <p>Select a block to see its details.</p>
      ) : (
        <SceneFields scene={scene} />
      )}
    </aside>
  );
}

function SceneFields({ scene }: { readonly scene: Scene }) {
  return (
    <dl>
      <dt>Id</dt>
      <dd>{scene.id}</dd>
      <dt>Targets</dt>
      <dd>
        <ValueList values={scene.targets} />
      </dd>
      <dt>Status</dt>
      <dd>{scene.status}</dd>
      <dt>Duration</dt>
      <dd>{scene.minDuration} ms</dd>
      <dt>Source events</dt>
      <dd>
        <ValueList values={scene.sourceEvents} />
      </dd>
    </dl>
  );
}

function ValueList({ values }: { readonly values: readonly string[] }) {
  if (values.length === 0) {
    return "None";
  }

  return (
    <ul>
      {values.map((value, index) => (
        <li key={`${index}:${value}`}>{value}</li>
      ))}
    </ul>
  );
}
