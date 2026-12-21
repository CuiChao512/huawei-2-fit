import {
  Bike,
  Dumbbell,
  Footprints,
  Mountain,
  PersonStanding,
  Sparkles,
  Waves,
} from "lucide-react";

import type { SportKey } from "../types";

export function SportGlyph({
  sportKey,
  size = 20,
  strokeWidth = 2,
}: {
  sportKey: SportKey;
  size?: number;
  strokeWidth?: number;
}) {
  const props = { size, strokeWidth, "aria-hidden": true };
  switch (sportKey) {
    case "running":
      return <Footprints {...props} />;
    case "cycling":
      return <Bike {...props} />;
    case "walking":
      return <PersonStanding {...props} />;
    case "hiking":
      return <Mountain {...props} />;
    case "swimming":
      return <Waves {...props} />;
    case "fitness":
      return <Dumbbell {...props} />;
    default:
      return <Sparkles {...props} />;
  }
}
