import type { JewelrySpecification } from '../../integrations/database/database.schema';

/** Specifications saved before stones had a cut get `cut: null`. */
export function withStoneCuts(
  specification: JewelrySpecification | null,
): JewelrySpecification | null {
  return (
    specification && {
      ...specification,
      stones: specification.stones.map((stone) => ({
        ...stone,
        cut: stone.cut ?? null,
      })),
    }
  );
}
