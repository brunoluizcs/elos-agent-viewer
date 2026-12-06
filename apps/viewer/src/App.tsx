import type { Renderer, SceneChange } from "@agent-viewer/renderer-port";

export function createShellRenderer(): Renderer {
  return {
    render(change: SceneChange): void {
      void change;
    },
  };
}

export function App() {
  return (
    <main>
      <h1>Agent Viewer</h1>
      <p>Renderer shell ready.</p>
    </main>
  );
}
