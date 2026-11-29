// lane 17: when the minimap is drawn. pure rule, the glue is Overview in GraphCanvas.

export interface MinimapRule {
  /** the tuning switch, off until the code block has its own layout */
  readonly on: boolean;
  readonly minWidthPx: number;
}

export function minimapShown(winWidth: number, rule: MinimapRule): boolean {
  return rule.on && winWidth >= rule.minWidthPx;
}
