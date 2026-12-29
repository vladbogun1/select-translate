"""Собирает extension/model из punct_cap_seg_47_language (Apache-2.0).

pip install onnx sentencepiece numpy
python scripts/model.py ПАПКА   # в папке punct_cap_seg_47lang_q8.onnx и spe.model:
  huggingface.co/Younicorn/punct_cap_seg_47_language-ONNX (файл spe_unigram_64k_lowercase_47lang.model)

Из словаря на 47 языков остаются кириллица и ASCII, лишние выходы сети отрезаны. Веса слоёв не меняются.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import onnx
import sentencepiece
from onnx import TensorProto, helper, numpy_helper
from onnx.utils import Extractor

source = Path(sys.argv[1])
out = Path(__file__).resolve().parent.parent / "extension" / "model"
out.mkdir(parents=True, exist_ok=True)

spm = sentencepiece.SentencePieceProcessor(str(source / "spe.model"))
KEEP = re.compile("^[\u2581\u0021-\u007e\u0430-\u045f\u0491\u00ab\u00bb\u2013\u2014\u2116\u20b4]+$")
kept = [i for i in range(spm.get_piece_size()) if i < 4 or KEEP.match(spm.id_to_piece(i))]

model = onnx.load(source / "punct_cap_seg_47lang_q8.onnx")
makers = {name: node for node in model.graph.node for name in node.output}
node = makers["post_preds"]
while node.op_type != "ArgMax":
    node = makers[node.input[0]]
logits = node.input[0]
model.graph.output.append(helper.make_tensor_value_info(logits, TensorProto.FLOAT, ["batch", "tokens", 16]))
model = Extractor(model).extract_model(["input_ids"], [logits, "seg_preds"])
for node in model.graph.node:
    node.output[:] = ["post_logits" if name == logits else name for name in node.output]
    node.input[:] = ["post_logits" if name == logits else name for name in node.input]
model.graph.output[0].name = "post_logits"

for tensor in model.graph.initializer:
    if tensor.name == "bert_model.embeddings.word_embeddings.weight_quantized":
        tensor.CopyFrom(numpy_helper.from_array(numpy_helper.to_array(tensor)[np.array(kept)], tensor.name))
onnx.checker.check_model(model)
onnx.save(model, out / "punctuation.onnx")

pieces = {"pieces": [spm.id_to_piece(i) for i in kept], "scores": [round(spm.get_score(i), 4) for i in kept]}
(out / "pieces.json").write_text(json.dumps(pieces, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
json.dump(kept, open(source / "kept.json", "w"))
print(len(kept), "кусочков;", *(f"{f.name} {f.stat().st_size / 1e6:.1f} МБ" for f in out.iterdir()))
