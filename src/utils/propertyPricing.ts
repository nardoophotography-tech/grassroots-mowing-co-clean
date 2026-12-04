export function standardPackageForBlock(area: number | null | undefined) {
  if (typeof area !== 'number' || !Number.isFinite(area) || area <= 0 || area > 500) return undefined;
  return area <= 100 ? 'town_block' : area <= 250 ? 'standard_yard' : 'corner_blocks';
}
