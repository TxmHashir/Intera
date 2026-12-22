/**
 * Recognises the mannequin skeleton that professional garment exports carry
 * (CLO3D, Marvelous Designer, Mixamo-rigged and DAZ avatars), so a garment can
 * be rigged from the real joint positions it was simulated on instead of from
 * guesses about its shape.
 *
 * Only the joints the try-on needs are mapped, to canonical names. Sides are
 * the avatar's own left/right; which one ends up on which side of the screen
 * is decided later from the positions.
 */

export type JointName =
  | "pelvis"
  | "neck"
  | "head"
  | "leftShoulder"
  | "leftElbow"
  | "leftWrist"
  | "rightShoulder"
  | "rightElbow"
  | "rightWrist";

const ALIASES: Record<JointName, string[]> = {
  pelvis: ["pelvis", "hips", "hip", "root"],
  neck: ["neck"],
  head: ["head"],
  // The shoulder JOINT is where the upper arm starts: "Arm"/"UpperArm" in most
  // rigs ("Shoulder" is usually the clavicle, nearer the neck).
  leftShoulder: ["leftarm", "leftupperarm", "lshldrbend", "lupperarm", "upperarml", "arml"],
  leftElbow: ["leftforearm", "lforearmbend", "lforearm", "forearml", "lowerarml", "leftlowerarm"],
  leftWrist: ["lefthand", "lhand", "handl"],
  rightShoulder: ["rightarm", "rightupperarm", "rshldrbend", "rupperarm", "upperarmr", "armr"],
  rightElbow: ["rightforearm", "rforearmbend", "rforearm", "forearmr", "lowerarmr", "rightlowerarm"],
  rightWrist: ["righthand", "rhand", "handr"],
};

const LOOKUP = new Map<string, JointName>();
for (const [joint, names] of Object.entries(ALIASES) as [JointName, string[]][]) {
  for (const n of names) LOOKUP.set(n, joint);
}

/** "mixamorig:LeftForeArm", "Left_ForeArm", "lForearmBend" → canonical name.
 *  three.js's GLTFLoader drops ":" from node names, so "joint:neck" can arrive
 *  as "jointneck". */
export function canonicalJoint(name: string): JointName | null {
  // Our own markers carry the canonical name itself.
  const marker = /^joint:?(\w+)$/.exec(name)?.[1].toLowerCase();
  if (marker) {
    const own = (Object.keys(ALIASES) as JointName[]).find((j) => j.toLowerCase() === marker);
    if (own) return own;
  }
  const key = name
    .toLowerCase()
    .replace(/^mixamorig\d*[:_]?/, "")
    .replace(/[^a-z]/g, "");
  return LOOKUP.get(key) ?? null;
}

/** The joints needed to rig a top from its skeleton. */
export const TOP_SKELETON: JointName[] = [
  "pelvis",
  "neck",
  "leftShoulder",
  "leftElbow",
  "leftWrist",
  "rightShoulder",
  "rightElbow",
  "rightWrist",
];
