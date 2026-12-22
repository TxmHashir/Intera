"""Roomlens body-scan service: one photo → body measurements via HMR 2.0.

POST /scan  (multipart: image=<jpeg|png>, height_cm=<number>)
  header x-body-scan-secret: <BODY_SCAN_SECRET>   (required if the env var is set)
→ {"heightCm", "shoulderCm", "chestCm", "waistCm", "hipCm", "inseamCm"}

Pipeline: torchvision Faster R-CNN finds the person (largest box) → HMR 2.0
(4D-Humans) predicts SMPL pose + shape → the SHAPE (betas) is re-posed to the
neutral T-pose → measure.py slices that mesh for circumferences, scaled to the
person's stated height.

LICENCE — READ BEFORE DEPLOYING: this uses the SMPL body model, licensed for
non-commercial research only. Running it for paying customers needs a
commercial SMPL licence (Meshcapade). The 4D-Humans code itself is MIT.
"""

from __future__ import annotations

import os
import sys

# The repo's (unused) renderers default PyOpenGL to EGL — Linux headless only.
# On Windows, use the native platform so importing hmr2 does not fail.
if sys.platform == "win32":
    os.environ.setdefault("PYOPENGL_PLATFORM", "nt")

import cv2
import numpy as np
import torch
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile

from hmr2.configs import CACHE_DIR_4DHUMANS
from hmr2.datasets.vitdet_dataset import ViTDetDataset
from hmr2.models import DEFAULT_CHECKPOINT, HMR2, SMPL, check_smpl_exists, download_models
from hmr2.utils import recursive_to

from measure import measure_mesh

SECRET = os.environ.get("BODY_SCAN_SECRET", "")
MAX_BYTES = 8 * 1024 * 1024

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

# SMPL: accept the user-downloaded neutral model from ./data under either of its
# published names (v1.0.0 via SMPLify, v1.1.0 via the SMPL site) and put it
# where hmr2 expects it. The file itself is licensed and never committed.
_smpl_target = os.path.join(CACHE_DIR_4DHUMANS, "data", "smpl", "SMPL_NEUTRAL.pkl")
if not os.path.exists(_smpl_target):
    import glob
    import shutil

    found = sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "*eutral*.pkl")))
    if found:
        os.makedirs(os.path.dirname(_smpl_target), exist_ok=True)
        shutil.copyfile(found[0], _smpl_target)

# Load once at start-up (several GB on first run; cached afterwards).
download_models(CACHE_DIR_4DHUMANS)


from contextlib import contextmanager


@contextmanager
def _empty_weights():
    """Create every nn.Parameter on the meta device as modules register it.

    Construction code still runs normally (a full meta-device context breaks
    the ViT, which calls .item() while building); each parameter exists in RAM
    only momentarily, so peak memory is one layer, not the whole model.
    """
    original = torch.nn.Module.register_parameter

    def register(self, name, param):
        original(self, name, param)
        if param is not None:
            p = self._parameters[name]
            self._parameters[name] = torch.nn.Parameter(p.to("meta"), requires_grad=p.requires_grad)

    torch.nn.Module.register_parameter = register
    try:
        yield
    finally:
        torch.nn.Module.register_parameter = original


def load_hmr2_lean(checkpoint_path: str):
    """Load HMR 2.0 in ~1.4 GB instead of ~5–6 GB.

    The stock loader reads the 2.7 GB checkpoint into RAM and also builds a
    randomly-initialised model of the same size before copying weights in. Here
    the model's parameters are created empty (meta) and the bf16 weights are
    attached directly from safetensors shards. SMPL is created for real, in
    float32, from the licensed .pkl. Inference runs under bf16 autocast.
    """
    from pathlib import Path

    from hmr2.configs import get_config

    cfg = get_config(str(Path(checkpoint_path).parent.parent / "model_config.yaml"), update_cachedir=True)
    if cfg.MODEL.BACKBONE.TYPE == "vit" and "BBOX_SHAPE" not in cfg.MODEL:
        cfg.defrost()
        cfg.MODEL.BBOX_SHAPE = [192, 256]
        cfg.freeze()
    check_smpl_exists()

    with _empty_weights():
        m = HMR2(cfg, init_renderer=False)
    if hasattr(m, "discriminator"):
        del m.discriminator  # training-only
    m.smpl = SMPL(**{k.lower(): v for k, v in dict(cfg.SMPL).items()})

    # Weights: the bf16 safetensors shards made once by convert_checkpoint.py
    # (1.35 GB instead of 2.7 GB, loadable on Windows). Loaded shard by shard
    # and attached without copying.
    import glob

    from safetensors.torch import load as load_bytes

    shards = sorted(glob.glob(os.path.join(CACHE_DIR_4DHUMANS, "hmr2_bf16", "*.safetensors")))
    if not shards:
        raise RuntimeError("Converted weights not found — run: python convert_checkpoint.py")
    for shard in shards:
        # Plain read + decode, deliberately NOT a memory-mapped load: PyTorch's
        # file mapping crashes (access violation) on Windows with these files.
        with open(shard, "rb") as f:
            m.load_state_dict(load_bytes(f.read()), strict=False, assign=True)
    leftover = [n for n, t in list(m.named_parameters()) + list(m.named_buffers()) if t.is_meta]
    if leftover:
        raise RuntimeError(f"Weights missing from checkpoint: {leftover[:5]}")
    return m, cfg


model, model_cfg = load_hmr2_lean(DEFAULT_CHECKPOINT)
model = model.to(device).eval()
faces = np.asarray(model.smpl.faces, dtype=np.int64)

# Person box: the app sends it (it already tracks the person live), so no
# detector is needed. Only when a caller sends no box is a detector loaded —
# lazily, because its weights are a further ~170 MB download.
_detector = None


def _detect_person(img: np.ndarray) -> np.ndarray | None:
    global _detector
    if _detector is None:
        from torchvision.models.detection import FasterRCNN_ResNet50_FPN_V2_Weights, fasterrcnn_resnet50_fpn_v2

        _detector = fasterrcnn_resnet50_fpn_v2(weights=FasterRCNN_ResNet50_FPN_V2_Weights.DEFAULT, box_score_thresh=0.6)
        _detector = _detector.to(device).eval()
    rgb = torch.from_numpy(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)).permute(2, 0, 1).float().div(255).to(device)
    with torch.no_grad():
        det = _detector([rgb])[0]
    boxes = det["boxes"][det["labels"] == 1].cpu().numpy()  # COCO class 1 = person
    if len(boxes) == 0:
        return None
    areas = (boxes[:, 2] - boxes[:, 0]) * (boxes[:, 3] - boxes[:, 1])
    return boxes[int(np.argmax(areas))]

app = FastAPI(title="Roomlens body scan")


@app.get("/health")
def health() -> dict:
    return {"ok": True, "device": str(device)}


@app.post("/scan")
async def scan(
    image: UploadFile = File(...),
    height_cm: float = Form(...),
    bbox: str = Form(default=""),
    x_body_scan_secret: str = Header(default=""),
) -> dict:
    if SECRET and x_body_scan_secret != SECRET:
        raise HTTPException(status_code=401, detail="Unauthorised")
    if not 120 <= height_cm <= 230:
        raise HTTPException(status_code=400, detail="height_cm must be 120–230")
    data = await image.read()
    if not data or len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Image missing or too large")
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(status_code=400, detail="Not a readable image")

    # 1. Person box: from the app ("x0,y0,x1,y1" in image pixels), else detect.
    h_img, w_img = img.shape[:2]
    box = None
    if bbox:
        try:
            x0, y0, x1, y1 = (float(t) for t in bbox.split(","))
            x0, x1 = max(0.0, min(x0, x1)), min(float(w_img), max(x0, x1))
            y0, y1 = max(0.0, min(y0, y1)), min(float(h_img), max(y0, y1))
            if x1 - x0 > 20 and y1 - y0 > 40:
                box = np.array([x0, y0, x1, y1], dtype=np.float32)
        except ValueError:
            box = None
    if box is None:
        box = _detect_person(img)
    if box is None:
        raise HTTPException(status_code=422, detail="No person found in the photo")
    box = box[None]

    # 2. HMR 2.0: SMPL pose + shape for that person.
    item = ViTDetDataset(model_cfg, img, box)[0]
    batch = recursive_to(torch.utils.data.default_collate([item]), device)
    with torch.no_grad():
        # bf16 weights → bf16 autocast; SMPL below runs in float32 for accuracy.
        with torch.autocast(device_type=device.type, dtype=torch.bfloat16):
            out = model(batch)
        betas = out["pred_smpl_params"]["betas"].reshape(1, -1).float()
        # 3. Same body shape, neutral T-pose (identity rotations), for measuring.
        eye = torch.eye(3, device=device)
        rest = model.smpl(
            betas=betas,
            body_pose=eye.expand(1, 23, 3, 3),
            global_orient=eye.expand(1, 1, 3, 3),
            pose2rot=False,
        )
    verts = rest.vertices[0].cpu().numpy()
    joints = rest.joints[0].cpu().numpy()  # OpenPose order: 2 = R shoulder, 5 = L shoulder
    shoulder = float(np.linalg.norm(joints[2] - joints[5]))
    mid_hip_y = float(joints[8][1])  # OpenPose 8 = mid-hip

    # 4. Tape-measure slices of the mesh, scaled to the stated height.
    return measure_mesh(verts, faces, height_cm, shoulder, mid_hip_y)
