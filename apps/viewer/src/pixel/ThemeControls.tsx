import { applyThemeQuery, type ThemeChoice } from "./catalog";
import type { ViewMode } from "./view-mode";

type ThemeControlsProps = {
  readonly view: ViewMode;
  readonly mapId: string;
  readonly characterId: string;
  readonly maps: readonly string[];
  readonly characters: readonly string[];
  readonly onChange: (choice: ThemeChoice) => void;
};

export function ThemeControls({
  view,
  mapId,
  characterId,
  maps,
  characters,
  onChange,
}: ThemeControlsProps) {
  const mapOptions = withCurrent(maps, mapId);
  const characterOptions = withCurrent(characters, characterId);

  function commit(next: ThemeChoice): void {
    applyThemeQuery(next);
    onChange(next);
  }

  return (
    <div>
      <label htmlFor="view-mode">View</label>
      <select
        id="view-mode"
        value={view}
        onChange={(event) => {
          const nextView =
            event.target.value === "swimlane" ? "swimlane" : "pixel";
          commit({ view: nextView, mapId, characterId });
        }}
      >
        <option value="pixel">Pixel art</option>
        <option value="swimlane">Swimlane</option>
      </select>
      <label htmlFor="theme-map">Map</label>
      <select
        id="theme-map"
        value={mapId}
        onChange={(event) => {
          commit({ view, mapId: event.target.value, characterId });
        }}
      >
        {mapOptions.map((id) => (
          <option key={id} value={id}>
            {id}
          </option>
        ))}
      </select>
      <label htmlFor="theme-character">Character</label>
      <select
        id="theme-character"
        value={characterId}
        onChange={(event) => {
          commit({ view, mapId, characterId: event.target.value });
        }}
      >
        {characterOptions.map((id) => (
          <option key={id} value={id}>
            {id}
          </option>
        ))}
      </select>
    </div>
  );
}

function withCurrent(
  ids: readonly string[],
  current: string,
): readonly string[] {
  if (ids.includes(current)) {
    return ids;
  }
  return [current, ...ids];
}
