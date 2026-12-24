// Labels for heart.glb. "mesh" is the node name in the GLB. "anchor" is in that mesh's own local space,
// so labels follow the part when it is pulled apart: mesh.localToWorld(new Vector3(...anchor)).
export type HeartLabel = { mesh: string; name: string; text: string; anchor: [number, number, number]; inside: boolean };

export const HEART_LABELS: HeartLabel[] = [
  {"mesh": "right_atrium", "name": "Right atrium", "text": "Receives oxygen-poor blood from the body through the two venae cavae.", "anchor": [-0.2962, -0.0153, 0.1048], "inside": false},
  {"mesh": "left_atrium", "name": "Left atrium", "text": "Receives oxygen-rich blood from the lungs through the pulmonary veins.", "anchor": [0.2579, 0.0097, -0.3752], "inside": false},
  {"mesh": "right_ventricle", "name": "Right ventricle", "text": "Pumps oxygen-poor blood to the lungs through the pulmonary artery.", "anchor": [-0.0004, -0.1541, 0.2937], "inside": false},
  {"mesh": "left_ventricle", "name": "Left ventricle", "text": "Pumps oxygen-rich blood to the whole body. It has the thickest wall because it pumps the farthest.", "anchor": [0.3538, -0.1614, 0.3121], "inside": false},
  {"mesh": "septum", "name": "Septum", "text": "The muscular wall that keeps oxygen-rich and oxygen-poor blood apart.", "anchor": [0.0332, -0.0076, 0.0237], "inside": true},
  {"mesh": "tricuspid_valve", "name": "Tricuspid valve", "text": "Three flaps between the right atrium and right ventricle. Stops blood flowing back into the atrium.", "anchor": [-0.019, 0.0397, -0.0285], "inside": true},
  {"mesh": "bicuspid_valve", "name": "Bicuspid (mitral) valve", "text": "Two flaps between the left atrium and left ventricle. Stops blood flowing back into the atrium.", "anchor": [-0.002, -0.0243, -0.0029], "inside": true},
  {"mesh": "pulmonary_semilunar_valve", "name": "Pulmonary semilunar valve", "text": "Stops blood in the pulmonary artery flowing back into the right ventricle.", "anchor": [0.0102, -0.0124, -0.0042], "inside": true},
  {"mesh": "aortic_semilunar_valve", "name": "Aortic semilunar valve", "text": "Stops blood in the aorta flowing back into the left ventricle.", "anchor": [0.0093, -0.002, -0.0052], "inside": true},
  {"mesh": "aorta", "name": "Aorta", "text": "The largest artery. Carries oxygen-rich blood from the left ventricle to the body.", "anchor": [-0.2285, 0.4832, 0.2224], "inside": false},
  {"mesh": "pulmonary_artery", "name": "Pulmonary artery", "text": "Carries oxygen-poor blood from the right ventricle to the lungs.", "anchor": [0.1728, -0.1008, 0.3962], "inside": false},
  {"mesh": "pulmonary_veins", "name": "Pulmonary veins", "text": "Carry oxygen-rich blood from the lungs to the left atrium.", "anchor": [0.4104, -0.0752, -0.1151], "inside": false},
  {"mesh": "superior_vena_cava", "name": "Superior vena cava", "text": "Brings oxygen-poor blood from the head, arms and upper body.", "anchor": [-0.1515, 0.2539, 0.0849], "inside": false},
  {"mesh": "inferior_vena_cava", "name": "Inferior vena cava", "text": "Brings oxygen-poor blood from the lower body.", "anchor": [-0.1015, -0.1631, 0.0385], "inside": false},
  {"mesh": "coronary_vessels", "name": "Coronary vessels", "text": "Run over the surface of the heart. Coronary arteries (red) supply the heart muscle with oxygen, and cardiac veins (blue) drain it.", "anchor": [0.3618, -0.1479, 0.3929], "inside": false},
];
