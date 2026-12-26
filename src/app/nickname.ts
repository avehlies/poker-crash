/** Posted scores are named from fixed lists, so no one can type anything into the channel. */
const ADJECTIVES = [
  'Salty', 'Sunny', 'Breezy', 'Lucky', 'Jolly', 'Brave', 'Bright', 'Cheerful', 'Clever', 'Merry', 'Gentle',
  'Happy', 'Kind', 'Nimble', 'Plucky', 'Shiny', 'Sparkly', 'Swift', 'Coral', 'Pearly', 'Tidal', 'Briny', 'Azure',
  'Aqua', 'Sandy', 'Coastal', 'Dapper', 'Radiant', 'Calm', 'Zesty', 'Noble', 'Seafaring',
];
const NOUNS = [
  'Otter', 'Dolphin', 'Turtle', 'Starfish', 'Seahorse', 'Octopus', 'Narwhal', 'Puffin', 'Pelican', 'Penguin',
  'Marlin', 'Stingray', 'Seal', 'Lobster', 'Jellyfish', 'Nautilus', 'Albatross', 'Heron', 'Gull', 'Salmon',
  'Swordfish', 'Angelfish', 'Squid', 'Anchor', 'Compass', 'Lighthouse', 'Lantern', 'Reef', 'Wave', 'Schooner',
  'Conch', 'Seashell',
];

export const NICKNAME_COUNT = ADJECTIVES.length * NOUNS.length;

export const isNicknameId = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < NICKNAME_COUNT;

export function nickname(id: number): string {
  if (!isNicknameId(id)) throw new RangeError('unknown nickname');
  return `${ADJECTIVES[Math.floor(id / NOUNS.length)]} ${NOUNS[id % NOUNS.length]}`;
}
