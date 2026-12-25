/** A custom SVG icon, for use with AppIcon. */
export interface IconDefinition {
  name: string;
  width: number;
  height: number;
  pathData: string;
}

export const makeCustomIcon = (
  name: string,
  width: number,
  height: number,
  pathData: string,
): IconDefinition => ({
  name,
  width,
  height,
  pathData,
});
