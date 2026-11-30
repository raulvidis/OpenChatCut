import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  type Prompt,
} from '@modelcontextprotocol/sdk/types.js';

const PROMPTS: Prompt[] = [
  {
    name: 'create-short-video',
    description: 'Cut the current project into a fast-paced vertical short video (hook, build-up, climax, wrap-up).',
    arguments: [{ name: 'topic', description: 'Topic/focus (optional)', required: false }],
  },
  {
    name: 'transcribe-and-caption',
    description: 'Transcribe audio/video clips on the timeline and generate captions (clips without audio are skipped automatically).',
    arguments: [{ name: 'track', description: 'Track alias, defaults to the audio track', required: false }],
  },
  {
    name: 'add-background-music',
    description: 'Find and place suitable background music for the current timeline, with loudness normalization.',
    arguments: [{ name: 'mood', description: 'Mood direction (optional)', required: false }],
  },
  {
    name: 'generate-script',
    description: 'Write narration/voiceover script for the current media and plan the shots.',
    arguments: [{ name: 'topic', description: 'Topic', required: true }],
  },
  {
    name: 'export-project',
    description: 'Export the current project as a finished video (MP4) and report export history.',
    arguments: [{ name: 'format', description: 'mp4 / prores (default mp4)', required: false }],
  },
  {
    name: 'clean-up-draft',
    description: 'Review the timeline: remove filler words and silent pauses, tighten gaps.',
    arguments: [],
  },
];

const PROMPT_TEXT: Record<string, string> = {
  'create-short-video': 'Please cut the current timeline into a fast-paced vertical short video: first review the media and decide on the hook, build-up, climax and wrap-up, then do the editing, music, captions and pre-publish checks. Topic: {topic}.',
  'transcribe-and-caption': 'Please transcribe the audio/video clips on track {track} and generate captions; skip clips without audio, and when done report which clips were skipped.',
  'add-background-music': 'Please choose and place suitable background music for the current timeline, normalize to about -14 LUFS, and make sure it doesn\'t clash with the voiceover. {topic}',
  'export-project': 'Please export the current project as a finished video (MP4 by default), check media integrity before exporting, and when done report the export history and file location.',
  'clean-up-draft': 'Please review the current timeline: remove filler words from the voiceover, remove silent pauses and tighten gaps, keeping captions in sync with the picture.',
};

export function registerMcpPrompts(server: Server): void {
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: PROMPTS }));
  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    const name = request.params.name;
    const args = request.params.arguments ?? {};
    const topic = typeof args.topic === 'string' ? args.topic.trim() : '';
    const track = typeof args.track === 'string' ? args.track.trim() : '';
    const mood = typeof args.mood === 'string' ? args.mood.trim() : '';
    const template = name === 'generate-script'
      ? `Please write a narration/voiceover script about "${topic}": first define the structure (opening hook, main points, closing call to action), then plan shots that match the media.`
      : PROMPT_TEXT[name];
    if (!template) throw new Error(`Unknown prompt ${name}`);
    const text = template
      .replace(/\{topic\}/g, topic || 'the current media')
      .replace(/\{track\}/g, track || 'A1');
    return {
      description: PROMPTS.find((prompt) => prompt.name === name)?.description,
      messages: [{
        role: 'user',
        content: { type: 'text', text: mood ? `${text} (mood: ${mood}）` : text },
      }],
    };
  });
}
