import type { SourceReference } from "./citations";
import type { Card, Language } from "./plan";

export type ArtifactView = "details" | "map";
/** Zoom factors relative to the fitted map. 1 shows the whole map inside the viewport. */
export const ZOOM_LEVELS = [1, 1.5, 2, 3, 4] as const;
export type ArtifactZoom = (typeof ZOOM_LEVELS)[number];

/** A proposal map opened from the conversation. It lives as long as the conversation does. */
export type MapArtifact = {
  id: string;
  source: SourceReference;
  card: Card;
  language: Language;
  view: ArtifactView;
  zoom: ArtifactZoom;
  fromExplain?: boolean;
  concern?: string;
};

export type ArtifactState = {
  conversation: number;
  byId: Record<string, MapArtifact>;
  activeId: string | null;
};

export type ArtifactAction =
  | {
      type: "open";
      source: SourceReference;
      card: Card;
      language: Language;
      view: ArtifactView;
      fromExplain?: boolean;
      concern?: string;
    }
  | { type: "view"; view: ArtifactView }
  | { type: "zoom"; zoom: ArtifactZoom }
  | { type: "close" }
  | { type: "reset" };

/** One artifact per map within a conversation and plan revision. `source.key` carries the revision and map ID. */
export function mapArtifactId(conversation: number, source: SourceReference) {
  return `conversation-${conversation}:${source.key}`;
}

export function createArtifactState(): ArtifactState {
  return { conversation: 1, byId: {}, activeId: null };
}

export function activeArtifact(state: ArtifactState): MapArtifact | null {
  return state.activeId ? (state.byId[state.activeId] ?? null) : null;
}

export function transitionArtifacts(state: ArtifactState, action: ArtifactAction): ArtifactState {
  switch (action.type) {
    case "open": {
      const id = mapArtifactId(state.conversation, action.source);
      const existing = state.byId[id];
      const artifact: MapArtifact = {
        id,
        source: action.source,
        card: action.card,
        language: action.language,
        view: action.view,
        zoom: existing?.zoom ?? 1,
        fromExplain: action.fromExplain,
        concern: action.concern,
      };
      return { ...state, byId: { ...state.byId, [id]: artifact }, activeId: id };
    }
    case "view":
    case "zoom": {
      const current = activeArtifact(state);
      if (!current) return state;
      const next = action.type === "view" ? { ...current, view: action.view } : { ...current, zoom: action.zoom };
      return { ...state, byId: { ...state.byId, [current.id]: next } };
    }
    case "close":
      return state.activeId ? { ...state, activeId: null } : state;
    case "reset":
      return { conversation: state.conversation + 1, byId: {}, activeId: null };
  }
}
