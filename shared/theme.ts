import { type Static, Type } from "typebox";

export const themeColorLabels = {
  background: "Background",
  surface: "Surface",
  "surface-raised": "Raised surface",
  text: "Text",
  "text-muted": "Muted text",
  accent: "Accent",
  border: "Border",
  "border-muted": "Muted border",
  danger: "Error",
  warning: "Warning",
  "focus-ring": "Focus ring",
} as const;

export type ThemeColor = keyof typeof themeColorLabels;
export const themeColors = Object.keys(themeColorLabels) as ThemeColor[];

const hexColorPattern = "^#[0-9a-fA-F]{6}$";
const hexColor = new RegExp(hexColorPattern);

const optionalColor = Type.Optional(
  Type.String({ minLength: 7, maxLength: 7, pattern: hexColorPattern }),
);
const colorProperties = Object.fromEntries(
  themeColors.map((color) => [color, optionalColor]),
) as Record<ThemeColor, typeof optionalColor>;

export const ThemeSchema = Type.Object(colorProperties, {
  additionalProperties: false,
});
export type Theme = Static<typeof ThemeSchema>;

export function isHexColor(value: string | undefined): value is string {
  return value?.length === 7 && hexColor.test(value);
}
