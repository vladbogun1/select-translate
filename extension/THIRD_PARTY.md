# Third-party components

## model/punctuation.onnx, model/pieces.json

[punct_cap_seg_47_language](https://huggingface.co/1-800-BAD-CODE/punct_cap_seg_47_language) by 1-800-BAD-CODE,
8-bit version from [Younicorn/punct_cap_seg_47_language-ONNX](https://huggingface.co/Younicorn/punct_cap_seg_47_language-ONNX).
Apache License 2.0, full text in [model/LICENSE](model/LICENSE).

Modified: the vocabulary is cut down to Cyrillic and ASCII pieces, unused outputs are removed (scripts/model.py in the repository).

## vendor/

[ONNX Runtime Web](https://github.com/microsoft/onnxruntime) by Microsoft, unmodified.
MIT License, full text in [vendor/LICENSE](vendor/LICENSE).
