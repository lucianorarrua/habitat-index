import type { Point } from "@habitat/shared";
import type { UrbanArea } from "./urban-area.ts";

export interface UrbanAreaRepository {
  save(urbanArea: UrbanArea): Promise<void>;
  contains(slug: string, point: Point): Promise<boolean>;
}
