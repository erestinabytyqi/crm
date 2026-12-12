import type { FieldDefinition } from "@prisma/client";
import type { ObjectConfig } from "./objects";

/** Fields you can filter on and columns you can show, for the "New list view" form. */
export function listFormOptions(cfg: ObjectConfig, defs: FieldDefinition[]) {
  const filterFields = cfg.fields
    .filter((f) => f.type !== "account" && f.type !== "owner" && f.type !== "longtext")
    .map((f) => ({ key: f.key, label: f.label, options: f.options }));
  const columns = [
    ...cfg.columns.map((c) => ({ key: c.key, label: c.label })),
    ...defs.map((d) => ({ key: `custom.${d.key}`, label: `${d.label} (custom)` })),
  ];
  return { filterFields, columns };
}
