# 041. iOS plays the HLS audio playlist

## Context

021 resolves a track to the direct URL of the chosen format. The direct audio URLs can stop partway through on iOS; the HLS audio playlist plays reliably. The same answer can carry the HLS master playlist that lists it. The master also lists video variants, so playing it makes the player download video nobody sees, spend data and start late.

## Decision

- On iOS, when the answer carries an HLS master, the resolver reads it through the `http` port, with the same timeout and no session token, and returns the URL of its audio-only playlist: the audio group of the highest-bandwidth variant, its default rendition, else its first.
- If the master cannot be read or has no audio playlist, the resolver returns the master's URL, which still plays, and logs `stream.hls_audio_fallback` with the cause. It is never a failure.
- Without a master, iOS plays the direct URL as before. A format still has to be chosen, because the track's duration comes from it.
- Android keeps the direct URL and never reads the master.
- Rejected: always playing the master (the video download above); keeping the direct URL on iOS (it can stop partway through).

This corrects 021 where it says the URL is the chosen format's on both platforms. The rest of 021 stands.

## Consequences

- A start on iOS makes one more request before the audio.
- A master that does not answer delays the start by up to the whole timeout before the fallback.
