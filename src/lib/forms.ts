import type { FieldDefinition } from "@prisma/client";
import type { FieldSpec, Row } from "./objects";

export class FormError extends Error {}

/** Turn a submitted form into data for Prisma, using the registry field types. */
export function parseStandardFields(fields: FieldSpec[], form: FormData): Row {
  const data: Row = {};
  for (const f of fields) {
    const raw = form.get(f.key);
    if (f.type === "checkbox") {
      data[f.key] = raw === "on";
      continue;
    }
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) {
      if (f.required) throw new FormError(`${f.label} is required`);
      data[f.key] = f.type === "number" || f.type === "currency" ? undefined : null;
      continue;
    }
    switch (f.type) {
      case "number":
        data[f.key] = parseInt(value, 10);
        break;
      case "currency":
        data[f.key] = value.replace(",", ".");
        break;
      case "date":
        data[f.key] = new Date(value);
        break;
      default:
        data[f.key] = value;
    }
  }
  // Drop undefined so Prisma keeps its defaults.
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
}

/** Custom field inputs are named "custom.<key>". */
export function parseCustomFields(defs: FieldDefinition[], form: FormData): Row {
  const out: Row = {};
  for (const d of defs) {
    const name = `custom.${d.key}`;
    if (d.type === "CHECKBOX") {
      out[d.key] = form.get(name) === "on";
      continue;
    }
    if (d.type === "MULTI_SELECT") {
      out[d.key] = form.getAll(name).map(String);
      continue;
    }
    const value = String(form.get(name) ?? "").trim();
    if (!value && d.required) throw new FormError(`${d.label} is required`);
    out[d.key] = d.type === "NUMBER" || d.type === "CURRENCY" ? (value ? Number(value.replace(",", ".")) : null) : value || null;
  }
  return out;
}

export function slugKey(label: string): string {
  return label
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s]/g, "")
    .trim()
    .replace(/\s+(\w)/g, (_, c: string) => c.toUpperCase())
    .slice(0, 40) || "field";
}
