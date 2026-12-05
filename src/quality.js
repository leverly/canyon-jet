const params = new URLSearchParams(location.search);

export const QUALITY = params.get('q') || 'high';
export const IS_LOW = QUALITY === 'low';
export const IS_MEDIUM = QUALITY === 'medium';

export const DPR_CAP = IS_LOW ? 1 : IS_MEDIUM ? 1.25 : 1.5;
export const USE_SHADOWS = !IS_LOW;
export const USE_BLOOM = !IS_LOW;
export const USE_SMAA = QUALITY === 'high';
export const USE_ROCK_DETAIL = !IS_LOW;
