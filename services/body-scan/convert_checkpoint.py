"""One-time conversion of the HMR 2.0 checkpoint to compact bf16 safetensors.

Why: the stock checkpoint is a 2.7 GB PyTorch file. Loading it normally needs
~5–6 GB of RAM at peak, and PyTorch's memory-mapped loading crashes on Windows
for a file this size. This script reads the checkpoint archive ONE TENSOR AT A
TIME (never the whole thing), converts the model weights to bfloat16 (half the
size; ample precision for body-shape estimation), and writes them as sharded
.safetensors files, which load reliably on every platform.

Usage (once):  .venv/Scripts/python convert_checkpoint.py
Output:        <4DHumans cache>/hmr2_bf16/model-0000N.safetensors
"""

from __future__ import annotations

import os
import pickle
import sys
import zipfile

if sys.platform == "win32":
    os.environ.setdefault("PYOPENGL_PLATFORM", "nt")

import numpy as np
import torch
from safetensors.torch import save_file

from hmr2.configs import CACHE_DIR_4DHUMANS
from hmr2.models import DEFAULT_CHECKPOINT

OUT_DIR = os.path.join(CACHE_DIR_4DHUMANS, "hmr2_bf16")
SHARD_BYTES = 300 * 1024 * 1024  # keep peak memory low

_DTYPES = {
    "FloatStorage": torch.float32,
    "DoubleStorage": torch.float64,
    "HalfStorage": torch.float16,
    "BFloat16Storage": torch.bfloat16,
    "LongStorage": torch.int64,
    "IntStorage": torch.int32,
    "BoolStorage": torch.bool,
    "ByteStorage": torch.uint8,
}


class _LazyStorage:
    def __init__(self, dtype, key, numel):
        self.dtype, self.key, self.numel = dtype, key, numel


class _LazyTensor:
    def __init__(self, storage, offset, size, stride):
        self.storage, self.offset, self.size, self.stride = storage, offset, tuple(size), tuple(stride)


def _rebuild_tensor(storage, offset, size, stride, *args, **kwargs):
    return _LazyTensor(storage, offset, size, stride)


def _rebuild_parameter(data, *args, **kwargs):
    return data


class _Unpickler(pickle.Unpickler):
    """Reads the checkpoint's structure without loading any tensor data."""

    def find_class(self, module, name):
        if module == "torch._utils" and name == "_rebuild_tensor_v2":
            return _rebuild_tensor
        if module == "torch._utils" and name == "_rebuild_parameter":
            return _rebuild_parameter
        if module == "torch" and name in _DTYPES:
            return name
        return super().find_class(module, name)

    def persistent_load(self, pid):
        _, storage_type, key, _location, numel = pid
        stype = storage_type if isinstance(storage_type, str) else getattr(storage_type, "__name__", str(storage_type))
        return _LazyStorage(_DTYPES[stype], key, numel)


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    with zipfile.ZipFile(DEFAULT_CHECKPOINT) as z:
        root = next(n for n in z.namelist() if n.endswith("data.pkl")).rsplit("/", 1)[0]
        with z.open(f"{root}/data.pkl") as f:
            ckpt = _Unpickler(f).load()
        state = ckpt["state_dict"]
        names = [k for k in state if not k.startswith(("smpl.", "discriminator."))]
        print(f"{len(names)} tensors to convert", flush=True)

        shard: dict[str, torch.Tensor] = {}
        shard_bytes, shard_no, done = 0, 0, 0

        def flush():
            nonlocal shard, shard_bytes, shard_no
            if shard:
                shard_no += 1
                save_file(shard, os.path.join(OUT_DIR, f"model-{shard_no:05d}.safetensors"))
                shard, shard_bytes = {}, 0

        for name in names:
            lt = state[name]
            st = lt.storage
            raw = z.read(f"{root}/data/{st.key}")
            flat = torch.from_numpy(np.frombuffer(raw, dtype=np.uint8).copy()).view(st.dtype)
            t = torch.as_strided(flat, lt.size, lt.stride, lt.offset).contiguous()
            if t.is_floating_point():
                t = t.to(torch.bfloat16)
            shard[name] = t
            shard_bytes += t.numel() * t.element_size()
            del raw, flat
            done += 1
            if shard_bytes >= SHARD_BYTES:
                flush()
                print(f"  {done}/{len(names)} tensors", flush=True)
        flush()
    print(f"done: {shard_no} shards in {OUT_DIR}", flush=True)


if __name__ == "__main__":
    main()
