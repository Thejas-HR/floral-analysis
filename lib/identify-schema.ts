import { Type, type Schema } from "@google/genai";

export const identifyResponseSchema: Schema = {
  type: Type.OBJECT,
  required: ["containsFlowers", "flowers"],
  properties: {
    containsFlowers: {
      type: Type.BOOLEAN,
      description:
        "True only when the image clearly contains one or more real flowers or bouquet elements.",
    },
    rejectMessage: {
      type: Type.STRING,
      description:
        "If containsFlowers is false, provide a short polite message asking user to upload a flower/bouquet image.",
    },
    flowers: {
      type: Type.ARRAY,
      description:
        "Each distinct flowering plant species visible. Merge duplicate stems of same species; set approximateCount.",
      items: {
        type: Type.OBJECT,
        required: ["tag", "species", "commonName", "confidence"],
        properties: {
          tag: {
            type: Type.STRING,
            description: "Short ALL CAPS HUD label, usually genus e.g. ROSA",
          },
          species: {
            type: Type.STRING,
            description: "Scientific name, mixed case e.g. Rosa spp.",
          },
          commonName: {
            type: Type.STRING,
            description: "Common name mixed case e.g. Rose",
          },
          confidence: {
            type: Type.NUMBER,
            description: "0-100 confidence for this identification",
          },
          approximateCount: {
            type: Type.INTEGER,
            description: "Visible stems or inflorescences of this species",
          },
          regionHint: {
            type: Type.STRING,
            format: "enum",
            enum: ["left", "center", "right", "top", "bottom"],
            description: "Rough image region where this species is most visible",
          },
        },
      },
    },
  },
};
