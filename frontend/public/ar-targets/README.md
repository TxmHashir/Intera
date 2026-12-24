# AR image targets

The Education → Interactive Human Heart AR feature loads a **compiled MindAR
image target** from this folder:

```
public/ar-targets/targets.mind
```

This file is **not** in the repo — it is compiled from your textbook's heart
illustration. To create it:

1. Open the MindAR Image Target Compiler:
   https://hiukim.github.io/mind-ar-js-doc/tools/compile
2. Upload a clear, high-contrast image of the printed figure students will scan.
3. Download the generated `targets.mind` and drop it here as `targets.mind`.

Until this file exists, the Heart AR page falls back to **Pin-to-Screen** mode
(the 3D heart is shown centred on screen, no camera tracking needed), so the
experience still works for testing on a plain webcam.

The heart model itself goes in `public/models/heart.glb` — see the Heart AR
module for the mesh-name / label / blood-flow mappings to tune for your model.
