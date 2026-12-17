# Brag workflow attribution

Sudo Launch adapts the inspect → plan → compose → deliver storyboard structure, scene pacing, and readable-hold guidance from https://github.com/latent-spaces/brag. Its bounded source-card renderer is independently implemented using Chromium and FFmpeg. It does not run upstream Hyperframes or include bundled Brag music/SFX. The app also exports a storyboard handoff for use with upstream Brag.

MIT License

Copyright (c) 2026 Shunit Haviv Hakimi

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Optional local voice

The separate `voice` install is user-initiated. No model, voice assets or native runtime binaries are checked into this repository.

- [Kokoro-82M, hexgrad](https://huggingface.co/hexgrad/Kokoro-82M) and the [ONNX conversion](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) declare Apache-2.0. See the pinned [q8 graph](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/blob/1939ad2a8e416c0acfeecc08a694d14ef25f2231/onnx/model_quantized.onnx) and [af_heart speaker file](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/blob/1939ad2a8e416c0acfeecc08a694d14ef25f2231/voices/af_heart.bin). [The manifest](voice/manifest.json) records hashes for the exact graph, tokenizer, config and fixed speaker. The speaker bundled in kokoro-js matches that speaker file byte for byte. No custom voice input or cloning is supported.
- [kokoro-js](https://github.com/hexgrad/kokoro/tree/main/kokoro.js) 1.2.1 and [Transformers.js](https://github.com/huggingface/transformers.js) 3.7.6 ship Apache-2.0 licenses; [ONNX Runtime](https://github.com/microsoft/onnxruntime) 1.21.0 declares MIT. [phonemizer](https://github.com/xenova/phonemizer.js) 1.2.1 is an Apache-2.0 wrapper around [eSpeak NG](https://github.com/espeak-ng/espeak-ng), which includes GPLv3 code and separately licensed components.
- Sudo Launch remains GPL-3.0-only. FFmpeg is a separate system tool whose license depends on the installed build. Review upstream notices and source obligations before redistributing a preassembled runtime. This inventory is not a grant of rights in a script, recording or voice likeness.
