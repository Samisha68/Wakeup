// Curated pool of household objects the alarm will challenge you with.
// Each entry maps to one or more ImageNet class indices (1000 classes, 0-indexed)
// that EfficientNet-Lite0 outputs. Match on ANY of the indices.
//
// All indices below were verified on 2026-05-16 against the canonical
// PyTorch ImageNet-1k label list (imagenet_classes.txt):
//   504 coffee mug   545 electric fan   589 hand blower   651 microwave
//   760 refrigerator 761 remote control 859 toaster       861 toilet seat
//   897 washer       898 water bottle
//
// NOTE on "slipper": ImageNet has NO generic "slipper" class. A house
// slipper gets classified as one of the footwear cluster depending on its
// shape — clog (502), Loafer (630), running shoe (770), sandal (774). We
// match against all four. (Index 986 "yellow lady's slipper" is an orchid
// flower, NOT footwear — deliberately excluded.)

export type Challenge = {
  id: string;
  label: string;
  classIndices: number[];
};

export const CHALLENGES: Challenge[] = [
  { id: "slipper",        label: "slipper",          classIndices: [502, 630, 770, 774] },
  { id: "fridge",         label: "refrigerator",     classIndices: [760] },
  { id: "washer",         label: "washing machine",  classIndices: [897] },
  { id: "fan",            label: "electric fan",     classIndices: [545] },
  { id: "microwave",      label: "microwave",        classIndices: [651] },
  { id: "toilet",         label: "toilet seat",      classIndices: [861] },
  { id: "remote",         label: "TV remote",        classIndices: [761] },
  { id: "mug",            label: "coffee mug",       classIndices: [504] },
  { id: "bottle",         label: "water bottle",     classIndices: [898] },
  { id: "toaster",        label: "toaster",          classIndices: [859] },
  { id: "hairdryer",      label: "hair dryer",       classIndices: [589] },
];

export function pickChallenge(seed?: number): Challenge {
  const i = seed != null
    ? Math.abs(seed) % CHALLENGES.length
    : Math.floor(Math.random() * CHALLENGES.length);
  return CHALLENGES[i];
}
