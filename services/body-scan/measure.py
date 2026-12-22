"""Body measurements from an SMPL mesh in its neutral T-pose.

Pure numpy/scipy so it can be unit-tested without a GPU or the HMR model.

The mesh comes from HMR 2.0's predicted shape (betas) re-posed to SMPL's zero
pose (a T-pose: arms horizontal at shoulder height, so horizontal slices
through the chest, waist and hips cut only the torso). Each circumference is
the perimeter of the convex hull of the slice — what a tape measure follows.

Heights for each slice are searched within anthropometric bands (fractions of
standing height from the floor), taking the widest chest, narrowest waist and
widest hips, the way a tailor measures.
"""

from __future__ import annotations

import numpy as np
from scipy.spatial import ConvexHull

# Fraction-of-height bands, measured up from the soles.
CHEST_BAND = (0.69, 0.76)
WAIST_BAND = (0.57, 0.66)
HIP_BAND = (0.47, 0.55)


def slice_points(vertices: np.ndarray, faces: np.ndarray, y: float) -> np.ndarray:
    """XZ points where the horizontal plane at height y cuts the mesh edges."""
    tri = vertices[faces]  # (F, 3, 3)
    pts = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        ya, yb = tri[:, a, 1], tri[:, b, 1]
        cross = (ya - y) * (yb - y) < 0
        if not np.any(cross):
            continue
        t = (y - ya[cross]) / (yb[cross] - ya[cross])
        p = tri[cross, a] + (tri[cross, b] - tri[cross, a]) * t[:, None]
        pts.append(p[:, [0, 2]])
    return np.concatenate(pts) if pts else np.empty((0, 2))


def circumference_at(vertices: np.ndarray, faces: np.ndarray, y: float, max_half_width: float) -> float:
    """Convex-hull perimeter of the torso slice at height y (metres)."""
    pts = slice_points(vertices, faces, y)
    # Keep the torso only, in case a hand or arm dips into the plane.
    pts = pts[np.abs(pts[:, 0]) < max_half_width]
    if len(pts) < 3:
        return 0.0
    hull = ConvexHull(pts)
    ring = pts[hull.vertices]
    return float(np.sum(np.linalg.norm(ring - np.roll(ring, 1, axis=0), axis=1)))


def band_extreme(vertices, faces, floor, height, band, pick, max_half_width, steps=15) -> float:
    ys = floor + height * np.linspace(band[0], band[1], steps)
    values = [circumference_at(vertices, faces, y, max_half_width) for y in ys]
    values = [v for v in values if v > 0]
    if not values:
        return 0.0
    return float(pick(values))


def measure_mesh(
    vertices: np.ndarray,
    faces: np.ndarray,
    height_cm: float,
    shoulder_joint_dist: float,
    hip_joint_y: float | None = None,
) -> dict:
    """Measurements in centimetres, scaled so the mesh matches the stated height.

    HMR's absolute body scale is only an estimate, but its PROPORTIONS are good;
    scaling to the person's real height keeps the proportions and fixes the size.
    """
    v = np.asarray(vertices, dtype=np.float64)
    floor, top = float(v[:, 1].min()), float(v[:, 1].max())
    mesh_h = top - floor
    scale = (height_cm / 100.0) / mesh_h  # metres → true metres

    torso_half = 0.25 * mesh_h  # generous: excludes T-posed arms, keeps the torso
    chest = band_extreme(v, faces, floor, mesh_h, CHEST_BAND, max, torso_half)
    waist = band_extreme(v, faces, floor, mesh_h, WAIST_BAND, min, torso_half)
    hip = band_extreme(v, faces, floor, mesh_h, HIP_BAND, max, torso_half)

    # Crotch: moving down from the hip joints, the first height where the body's
    # cross-section splits into two legs (no surface on the centre line). Taking
    # "the lowest centre-line point" instead mistakes touching knees for it.
    hip_y = hip_joint_y if hip_joint_y is not None else floor + 0.53 * mesh_h
    crotch = None
    for y in np.linspace(hip_y, hip_y - 0.15 * mesh_h, 60):
        pts = slice_points(v, faces, y)
        if len(pts) and not np.any(np.abs(pts[:, 0]) < 0.006 * mesh_h):
            crotch = float(y)
            break
    if crotch is None:  # thighs touch all the way down: typical offset below the hip joints
        crotch = hip_y - 0.05 * mesh_h

    to_cm = scale * 100.0
    return {
        "heightCm": round(height_cm, 1),
        # Shoulder breadth across the deltoids ≈ 1.18 × the joint distance
        # (the same factor the in-browser estimate uses).
        "shoulderCm": round(shoulder_joint_dist * 1.18 * to_cm, 1),
        "chestCm": round(chest * to_cm, 1),
        "waistCm": round(waist * to_cm, 1),
        "hipCm": round(hip * to_cm, 1),
        "inseamCm": round((crotch - floor) * to_cm, 1),
    }
