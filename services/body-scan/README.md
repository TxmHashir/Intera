# Body-scan service (HMR 2.0 / SMPL)

Optional, server-side 3D body reconstruction for the try-on **"Measure me"** scan.
It takes one front-facing photo and the person's height, and returns chest,
waist, hip, inseam, shoulder and height measurements in centimetres.

Without this service the app still measures people. It uses an in-browser
estimate from their silhouette (`app/(dashboard)/dashboard/try-on/body-measure.ts`),
which is free and commercial-safe. When this service is configured, the app
sends one photo here and uses the 3D result instead, falling back to the
silhouette estimate on any error.

## ⚠️ Licence: read before deploying

- The **4D-Humans** code is MIT.
- It requires the **SMPL** body model, which is licensed for **non-commercial
  research only**. Using it for paying shops requires a **commercial SMPL
  licence from Meshcapade**.
- The pretrained HMR 2.0 weights were trained on research datasets. Check
  their terms for commercial use too.

**Do not set `BODY_SCAN_URL` in production without the commercial licence.**

## How it works

1. A torchvision Faster R-CNN finds the person and takes the largest box. The
   repo's demo uses detectron2 for this, which is much harder to install.
2. HMR 2.0 predicts the SMPL pose and **shape** (10 "betas").
3. That shape is re-posed to SMPL's neutral T-pose, so posture can't change
   the numbers.
4. `measure.py` cuts horizontal slices through the mesh, like a tape measure:
   the widest chest, narrowest waist and widest hips within anatomical height
   bands, plus the crotch height for the inseam. Everything is scaled to the
   person's stated height. HMR's proportions are good; its absolute scale is a
   guess.

`measure.py` has no GPU or model dependency. It was verified on a synthetic
mesh with known circumferences (all within 0.1%).

## Run it (needs an NVIDIA GPU)

```bash
conda create -n body-scan python=3.10 && conda activate body-scan
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu121
pip install -e /path/to/4D-Humans          # the repo, as the `hmr2` package
pip install -r requirements.txt

# SMPL: register at https://smpl.is.tue.mpg.de, download the neutral model,
# and place it here (licence above):
mkdir -p data && cp basicModel_neutral_lbs_10_207_0_v1.0.0.pkl data/

export BODY_SCAN_SECRET=<a long random string>
uvicorn server:app --host 0.0.0.0 --port 8000
```

The first start downloads the HMR 2.0 checkpoint (a few GB) into
`~/.cache/4DHumans`. Later starts are quick. Check it's up with
`GET /health`.

### Low-memory or Windows machines (how the local test box runs)

- **Convert the checkpoint once:** `python convert_checkpoint.py`. It turns the
  2.7 GB checkpoint into about 1.35 GB of bfloat16 `.safetensors` shards,
  reading one tensor at a time. The server loads these shards and runs under
  bf16 autocast, so it needs about 2.3 GB of RAM instead of 5–6 GB.
  PyTorch's memory-mapped loading crashes on Windows with these files, so the
  shards are read as plain bytes.
- **Start it with `run.ps1` (PowerShell) or `run.sh` (Git Bash).** Both keep
  every cache in `./.home` (git-ignored, on this drive), set the OpenGL
  platform Windows needs, and load the shared secret from `./.env`.
- **The person box comes from the app:** the try-on already tracks the body,
  so no detector is needed. The torchvision detector is only loaded, and
  downloaded (about 170 MB), if a caller sends no box.
- **Speed:** about 22 s per scan on a laptop CPU (i7-10610U), and about 1 s on
  a GPU.

A Docker image for RunPod, Modal or any NVIDIA host is in `Dockerfile`. Mount
the SMPL file and the model cache as volumes.

## Connect the app

In the Next.js app's environment (`.env.local`, or Vercel project settings):

```
BODY_SCAN_URL=https://your-gpu-host.example.com
BODY_SCAN_SECRET=<same secret as the service>
```

With `BODY_SCAN_URL` set, the try-on page enables 3D reconstruction.
`app/api/body-scan` checks the user is signed in, rate-limits them, validates
the photo, and forwards it with the secret, so the browser never sees the
service URL or the secret.
