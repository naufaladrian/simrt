import { z } from "zod";

export const PAGE_SIZE = 25;
export const pageSchema = z.int().min(1).max(1000000).default(1);

export function parsePage(value: unknown) {
  return z.coerce.number().pipe(pageSchema.unwrap()).catch(1).parse(value);
}
