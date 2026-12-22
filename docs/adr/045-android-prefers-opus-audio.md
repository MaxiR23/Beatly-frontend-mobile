# 045. Android prefers Opus audio

## Context

021 has the stream resolver pick a format per platform, by container and
then by bitrate, and puts `audio/mp4` before `audio/webm` on Android. It
gives no reason for that order. Android can play both.

## Decision

On Android the resolver takes the highest-bitrate `audio/webm` (Opus)
format that has a URL, and `audio/mp4` (AAC) when there is none. The
container decides before the bitrate, so a webm wins over an mp4 with a
higher bitrate: bitrates of different codecs are not comparable.

iOS does not change: `audio/mp4` for the format, and the audio playlist
of the HLS master for the URL (041).

This corrects the Android order of 021. The rest of 021 stands.

Rejected:

- Taking the highest bitrate across both containers: the figures do not
  compare across codecs, and the goal is Opus first.
- Trying mp4 after the engine fails on a webm: the resolver or the player
  would have to remember the failed container, and the retry and failure
  rules are not part of this change.

## Consequences

- A webm with a URL that the engine cannot play fails with the error
  state and a retry, and the retry picks webm again.
- In development builds, `stream.resolved` logs the chosen container and
  bitrate.
