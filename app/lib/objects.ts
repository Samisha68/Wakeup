// NOTE: the wake mechanic is now a MATH challenge — objects are no longer
// photographed or classified. This pool survives only as an opaque tag: at
// deposit time `pickChallenge().id` is hashed (sha256) into the on-chain
// `challenge_hash`, which the program stores but never re-checks. The
// `classIndices` below are now vestigial. A later cleanup PR may replace this
// with a constant "math" id; kept for now to avoid touching the deposit path.
//
// (Historic) Each entry maps to one or more ImageNet class indices that the
// retired EfficientNet-Lite0 classifier output.
//
// Indices (canonical PyTorch ImageNet-1k label list, imagenet_classes.txt):
//   504 coffee mug      898 water bottle    760 refrigerator
//   545 electric fan    861 toilet seat     620 laptop / 681 notebook
//   418 ballpoint / 563 fountain pen        894 wardrobe / 493 chiffonier
//   slipper -> footwear cluster: 502 clog, 630 Loafer, 770 running shoe,
//   774 sandal (ImageNet has no generic "slipper" class)
//
// NOT INCLUDED: "fork" and "spoon" were requested, but ImageNet-1k has no
// "fork" class at all, and only "wooden spoon" for spoon. Including them would
// create challenges the model cannot verify, soft-locking the alarm. Cutlery
// would need a different (object-detection) model.

export type Challenge = {
  id: string;
  label: string;
  classIndices: number[];
};

export const CHALLENGES: Challenge[] = [
  { id: "mug",      label: "coffee mug",     classIndices: [504] },
  { id: "bottle",   label: "water bottle",   classIndices: [898] },
  { id: "pen",      label: "pen",            classIndices: [418, 563] },
  { id: "fridge",   label: "refrigerator",   classIndices: [760] },
  { id: "fan",      label: "electric fan",   classIndices: [545] },
  { id: "toilet",   label: "toilet seat",    classIndices: [861] },
  { id: "slipper",  label: "slipper",        classIndices: [502, 630, 770, 774] },
  { id: "laptop",   label: "laptop",         classIndices: [620, 681] },
  { id: "wardrobe", label: "wardrobe",       classIndices: [894, 493] },
];

export function pickChallenge(seed?: number): Challenge {
  const i = seed != null
    ? Math.abs(seed) % CHALLENGES.length
    : Math.floor(Math.random() * CHALLENGES.length);
  return CHALLENGES[i];
}
