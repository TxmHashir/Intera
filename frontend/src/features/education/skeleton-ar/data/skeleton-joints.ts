// The "Joints" clip in skeleton.glb plays every movement in turn. start and end are seconds inside that clip,
// so one joint can be shown alone. "position" is the joint centre in the GLB's space (child of gltf.scene) at rest.
export type SkeletonJoint = { id: string; name: string; type: string; text: string; start: number; end: number; position: [number, number, number] };

export const SKELETON_JOINTS: SkeletonJoint[] = [
  {"id": "elbow", "name": "Elbow", "type": "Hinge joint", "text": "Bends and straightens in one direction, like a door.", "start": 0.0, "end": 2.0, "position": [-0.2557, 0.2847, -0.0438]},
  {"id": "shoulder", "name": "Shoulder", "type": "Ball-and-socket joint", "text": "Moves in almost every direction.", "start": 2.0, "end": 4.0, "position": [-0.1972, 0.62, -0.0348]},
  {"id": "knee", "name": "Knee", "type": "Hinge joint", "text": "Bends and straightens the leg.", "start": 4.0, "end": 6.0, "position": [0.0889, -0.4819, -0.0355]},
  {"id": "hip", "name": "Hip", "type": "Ball-and-socket joint", "text": "Lets the leg swing forward, back, sideways and turn.", "start": 4.0, "end": 6.0, "position": [0.0976, 0.0037, -0.0087]},
  {"id": "neck", "name": "Neck", "type": "Pivot joint", "text": "Lets the head turn from side to side.", "start": 6.0, "end": 7.6, "position": [-0.0002, 0.8096, -0.0206]},
  {"id": "jaw", "name": "Jaw", "type": "Moves like a hinge", "text": "Opens and closes the mouth.", "start": 7.6, "end": 8.5, "position": [0.0, 0.8459, 0.0023]},
];
