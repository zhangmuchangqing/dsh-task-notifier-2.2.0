# Audio sources and redistribution

The v2.1 candidate does not bundle Leap or any other third-party recording. No redistribution or commercial-use permission for the earlier user-supplied Leap recording has been established. The plugin's MIT license does not grant rights in that recording. Do not add it to a distribution without separately establishing the applicable permission and attribution requirements. Original user files are outside this change and must be preserved.

The classic (`semantic` configuration value) and `wood` banks are generated deterministically by the project's JavaScript synthesizer in `src/sound.js`; these generated project sounds are covered by the project's MIT license. The existing `system` choice requests Windows sound aliases, not packaged recordings. `none` is silent.

The default configuration remains `wood`. Completion now uses that bank's existing synthesized completion signature, rather than the earlier Leap override. An explicitly saved `semantic` choice uses its own classic synthesized completion signature. Failure and approval signatures are unchanged. WAV caches are reused only when their bytes equal the current generated bank; missing or corrupt entries are regenerated. A cache write failure yields an empty path for that sound, without introducing a fallback system beep.

For compatibility, `ensureLeapSuccessSound(cacheDir)` remains exported and returns an empty string without accessing files. Existing Runtime callers that conditionally apply this override retain their independently generated success banks. This candidate introduces no local custom-audio path, environment discovery, import, or redistribution feature.

Tests use generated PCM fixtures in isolated temporary directories. They verify container format, deterministic bank bytes, unchanged existing failure/approval signatures, cache repair, compatibility selections and refusal behavior. They do not play audio or establish human audibility. No original Leap audio content is needed for these tests.
