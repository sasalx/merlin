import { type Static, Type } from "typebox";

export const ConfigurationSchema = Type.Object(
  {
    version: Type.Literal(1),
    title: Type.String({
      minLength: 1,
      maxLength: 80,
      pattern: "^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$",
    }),
  },
  { additionalProperties: false },
);

export type Configuration = Static<typeof ConfigurationSchema>;

export const ConfigurationResponseSchema = Type.Object(
  {
    configuration: ConfigurationSchema,
    warning: Type.Union([Type.String({ maxLength: 200 }), Type.Null()]),
  },
  { additionalProperties: false },
);

export type ConfigurationResponse = Static<typeof ConfigurationResponseSchema>;
