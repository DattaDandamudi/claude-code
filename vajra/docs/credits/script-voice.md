# Credits: script, text and voices (script-voice)

**Every spoken line in this game is synthetic.** No actor was recorded for it and no real person's voice was cloned or imitated on purpose. Breaths and cries of effort (falls, blows, pain) are freely licensed recordings of people, each named with its author in [sfx-audio.md](sfx-audio.md). All lines were spoken by the open Kokoro-82M model on the machine that built the game, then shaped into characters with signal processing we wrote (`pipeline/vo/fx.py`). The credits screen says so too (`credits.voices.note`).

## Shipped with the game
| What | Name | Author | Source | Licence |
|---|---|---|---|---|
| Speech in `assets/audio/vo/**` was generated with | Kokoro-82M v1.0 (weights and voice styles hf_alpha, hf_beta, hm_omega, hm_psi, bf_emma, bm_george, bm_daniel, bm_lewis, am_onyx, am_fenrir, am_michael) | hexgrad | https://huggingface.co/hexgrad/Kokoro-82M | Apache-2.0 |
| Verses of the Rig Veda, 1.32.1 and 1.32.2, on screen | Traditional text | The Vedic poets | https://sa.wikisource.org (to check the wording) | Public domain |

The dialogue, the Codex, all interface text in English and Hindi, and the translations of both verses are written for this game.

## Used on the workbench only, not shipped
| Tool | Author | Source | Licence | For |
|---|---|---|---|---|
| kokoro-onnx 0.7.0 and its ONNX conversion of the model | thewh1teagle | https://github.com/thewh1teagle/kokoro-onnx | MIT (code), Apache-2.0 (weights) | Running the voice model |
| ONNX Runtime | Microsoft | https://onnxruntime.ai | MIT | Running the voice model |
| eSpeak NG, through espeakng-loader and phonemizer-fork | eSpeak NG authors; thewh1teagle; M. Bernard and others | https://github.com/espeak-ng/espeak-ng | GPL-3.0 | Text to phonemes, corrected by `pipeline/vo/g2p.py` |
| faster-whisper 1.2.1 with OpenAI Whisper weights | SYSTRAN; OpenAI | https://github.com/SYSTRAN/faster-whisper | MIT | Listening back: does the line say what the script says? |
| DNSMOS, from speechmos 0.0.1.1 | Microsoft | https://pypi.org/project/speechmos/ | MIT | An estimate of sound quality when choosing voices |
| FFmpeg with rubberband and LAME | FFmpeg, Breakfast Quay, LAME | https://ffmpeg.org | LGPL/GPL | Pitch layers and MP3 encoding |
| NumPy, SciPy | NumPy and SciPy developers | https://scipy.org | BSD-3-Clause | Signal processing |

## Texts read while writing the Codex
Rig Veda and Shatapatha Brahmana (Sanskrit, sa.wikisource.org); The Mahabharata, translated by Kisari Mohan Ganguli, 1883 to 1896 (Project Gutenberg). Both public domain. Nothing is quoted from a modern translation.
