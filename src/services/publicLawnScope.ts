// Online pricing uses the selected work scope. Customers cannot set a duration.
// These conservative starting allocations use the existing 60-minute minimum
// and 30-minute increments. Review them against completed jobs.
export const LAWN_SIZE_IDS = ['up_to_100', 'up_to_250', 'up_to_500', 'over_500', 'unsure'] as const;
export const GRASS_IDS = ['maintained', 'overgrown', 'unsure'] as const;
export const ACCESS_IDS = ['easy', 'difficult', 'unsure'] as const;
export const FREQUENCY_IDS = ['one-off', 'fortnightly', 'weekly'] as const;

export type LawnSize = typeof LAWN_SIZE_IDS[number];
export type LawnFrequency = typeof FREQUENCY_IDS[number];
export type PublicLawnScope = {
  size: LawnSize;
  grass: typeof GRASS_IDS[number];
  access: typeof ACCESS_IDS[number];
  frequency: LawnFrequency;
  extras: boolean;
};
export type LawnScopeDraft = Partial<PublicLawnScope>;

export const LAWN_SIZE_OPTIONS = [
  { id: 'up_to_100', label: 'Up to 100 m²', servicePackage: 'town_block', minutes: 60 },
  { id: 'up_to_250', label: 'Over 100 to 250 m²', servicePackage: 'standard_yard', minutes: 60 },
  { id: 'up_to_500', label: 'Over 250 to 500 m²', servicePackage: 'corner_blocks', minutes: 90 },
] as const;

export function resolvePublicLawnScope(scope: LawnScopeDraft) {
  if (!scope.size || !scope.grass || !scope.access || !scope.frequency || typeof scope.extras !== 'boolean') {
    return { kind: 'incomplete' } as const;
  }
  const size = LAWN_SIZE_OPTIONS.find(option => option.id === scope.size);
  if (!size || scope.grass !== 'maintained' || scope.access !== 'easy' ||
      scope.frequency !== 'one-off' || scope.extras) {
    return { kind: 'quote' } as const;
  }
  return { kind: 'booking', servicePackage: size.servicePackage, minutes: size.minutes } as const;
}

export function lawnScopeDescription(scope: LawnScopeDraft) {
  const size = LAWN_SIZE_OPTIONS.find(option => option.id === scope.size)?.label ??
    (scope.size === 'over_500' ? 'Over 500 m²' : scope.size === 'unsure' ? 'Size unsure' : '');
  return [
    size && 'Lawn size: ' + size,
    scope.grass && 'Grass: ' + scope.grass,
    scope.access && 'Access: ' + scope.access,
    scope.frequency && 'Requested frequency: ' + scope.frequency,
    scope.extras && 'Additional work requested',
  ].filter(Boolean).join('\n');
}
