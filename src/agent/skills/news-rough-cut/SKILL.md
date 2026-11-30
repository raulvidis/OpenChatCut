---
name: news-rough-cut
description: Smart news rough cut - turn news footage into a complete, logically clear, tightly paced short news video. Use when the user asks to rough-cut news, edit news, turn news footage into a short video, smart rough cut, news rough cut, edit a news video, or provides news footage (press conference / interview / on-scene / surveillance footage) to be cut into a factual news short. Never add music, voiceover, or sound effects.
---

# News Rough Cut

Rough-cut news footage into a short news video that is complete in content, clear in logic, and tight in pacing. Stay faithful to the original footage, add no external sound, and keep an objective, formal, tight, and clear informational news style.

This is an OpenChatCut-native workflow. Use the current project's assets, transcript, word-level editing, timeline, and editing tools. Do not depend on external download or transcode pipelines.

## Workflow Overview

1. **Fully analyze the footage** (mandatory before editing): identify the news event, core topic, key people, important conclusions, and usable shots, then decide the storyline and final duration. Use `read_project`, `transcribe_track`, and `view_timeline_frames` to check the footage segment by segment.
2. **Topic analysis and duration**: determine how many topics the footage contains and separate the core topic from secondary content.
3. **Content organization**: open directly with the most important news result / core conclusion / latest development / key on-scene shot, with no build-up.
4. **Edit execution**: filter by the keep/delete rules; cut speech at semantically complete points.
5. **Audio keeps only the original sound of the target news footage**: before editing, put only the news footage the user explicitly specified/selected, plus its original ambient sound, on the allowed-source list. If nothing was explicitly specified, use only the news visuals and ambient sound already on the active timeline. BGM, sound effects, voiceover, narration, and other unselected assets in the media pool must never become allowed sources, even if they already existed.
6. **Final check**: play back segment by segment to verify factual fidelity, complete speech semantics, and natural cut transitions.

## Topic Analysis and Duration

- As a rule, one finished video follows **one core news storyline**.
- If the footage contains several independent topics, prefer the one with the **highest news value, most complete information, and best visual coverage**; **do not force unrelated topics** into the same video.
- Final duration is not fixed; determine it automatically from:
  - the amount of information in the core story;
  - the length of usable speech;
  - the stage of the event and its latest developments;
  - the number of key on-scene shots;
  - the time needed to keep the news semantically complete.
- With little information, **make the video shorter** rather than padding with unrelated content; with more information it may run longer. **Never cut off speech, omit key facts, or break the news logic just to shorten it.**

## Content Organization

Open directly with the most important news result, core conclusion, latest development, or key on-scene shot; no lengthy build-up. Organize the whole piece as:

1. What happened;
2. What the latest developments are;
3. The final result, follow-on impact, or related responses.

If the event is still ongoing, **end with the latest confirmed development**; never speculate about the outcome.

## Keep Rules

Prioritize keeping:

- the core facts of the news event;
- time, place, people, and outcome;
- latest developments and authoritative responses;
- substantive speech from important people;
- on-scene, interview, press conference, surveillance, and other relevant usable footage;
- key shots that directly show how the event unfolded, its result, or its impact.

Everything kept must serve the core news storyline.

## Delete Rules

Delete:

- ads and commercial promotion;
- program promos, channel branding, intros and outros;
- host small talk and content-free transitions;
- repeated statements and repeated shots;
- dead pauses, filler words, and obvious blank stretches;
- lengthy background unrelated to the core event;
- secondary content that does not affect understanding of the news;
- segments that are unverifiable, ambiguous, or easily misleading.

## Speech Editing Rules

- Speech must remain **semantically complete**.
- Prefer cutting at:
  - the end of a complete sentence;
  - a natural pause by the speaker;
  - a clear turn in what is being said;
  - a natural shot transition.
- **Never** cut in the middle of a sentence, **never** keep only part of a statement so that its meaning changes, and **never** splice together speech from different times or contexts.
- For a long statement, you may delete repetitive, vague, or irrelevant sentences, but what remains must **stand on its own as a complete thought**.
- Use the word-level editing tool (transcript) to delete word by word, so cut points land on complete sentence boundaries.

## Fact and Logic Requirements

The edit must stay faithful to the original news footage. Never:

- change the original meaning of what someone said;
- exaggerate or downplay facts;
- wrongly link different events;
- create false cause and effect through shot juxtaposition;
- present speculation as established fact;
- mislead viewers with shots that do not match the news event;
- delete necessary context or causes for the sake of pacing.

## Audio Requirements

- **Do not add** any background music, dubbing, narration, sound effects, transition sounds, or other external audio.
- Keep only voices and necessary ambient sound from the original footage that relate directly to the news.
- Remove ad music, program packaging music, and sounds unrelated to the core news.
- At cut points, keep the original voices joining naturally and avoid abrupt cutoffs, overlaps, pops, or obvious volume jumps (fine-tune cut points with `edit_item` fadeInSeconds/fadeOutSeconds; no music needed).

## Overall Style

- Objective, formal, tight, and clear informational news style.
- Pacing is driven by the news content; do not chase a fixed duration or rapid cutting.
- Every kept segment must carry clear informational value; maximize information density while keeping the content complete.
- No decorative text, filters, or transition effects; a basic dissolve may soften a hard cut, but keep news restraint as the principle.

## OpenChatCut Tool Mapping

- `read_project` / `read_timeline`: read the project and timeline state first, and record the `sourceAssetId` and `src` of allowed sources within the scope above; never automatically add every asset in the media pool.
- `transcribe_track` + transcript word-level editing: cut speech at semantically complete points, remove filler words/repetition.
- `view_timeline_frames`: verify visual content and key on-scene shots.
- `edit_item` (trim / ripple delete / fade) and `split_item` (split): edit by the keep/delete rules and smooth cut points.
- `edit_track`: create, adjust, or tighten voice and ambient tracks when multi-track cleanup is needed.
- Before output, run `read_project` again to confirm every final `video` / `audio` item comes from an allowed source and there is no BGM, sound effect, dubbing, or narration, then use the preview/export pre-check to verify duration and content completeness.

## Reference Files

- When producing the final cut, follow the fixed deterministic workflow and mandatory acceptance checklist in [references/deterministic-execution-and-acceptance.md](references/deterministic-execution-and-acceptance.md): environment check -> footage analysis -> generate a single edit plan -> execute in one pass -> item-by-item final acceptance (at least 1 video track clip, no external audio added, speech semantically complete, natural cut transitions).
