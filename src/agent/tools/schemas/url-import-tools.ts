import type { AgentToolSchema } from '../../tool-schema';

const MEDIA_TYPE_ENUM = ['audio', 'gif', 'image', 'svg', 'video'] as const;
const PUSH_TYPE_ENUM = [
  'audio', 'effect', 'gif', 'image', 'motion-graphic', 'svg', 'transition', 'video',
] as const;

export const URL_IMPORT_TOOL_SCHEMAS: AgentToolSchema[] = [
  {
    name: 'download_media',
    description: [
      'Download a media file from a public URL into the project media pool.',
      'Accepts a single url or array of urls. Type inferred from extension / Content-Type; pass type to override.',
      'Local-dev: server fetches bytes into /media/uploads (S3 stand-in). Returns { failed, succeeded, results } like push_asset.',
      'Serial: URLs download one at a time and each gets its own row. An unreachable host is a failed row, never a remote fallback.',
      'Each successful row carries probe (duration, dimensions, fps, audio/video tracks, codecs, qualityRisks) measured by the local ffprobe at import time — do not call probe_media for a file you just downloaded. Bytes that are not readable media fail as not_media and never enter the pool.',
    ].join(' '),
    input_schema: {
      type: 'object',
      properties: {
        url: {
          // Accept one URI or an array of URIs.
          anyOf: [
            { type: 'string', format: 'uri' },
            { type: 'array', items: { type: 'string', format: 'uri' } },
          ],
          description: 'HTTP(S) URL or array of URLs.',
        },
        name: {
          type: 'string',
          description: 'Override display name. Ignored for batch (>1 url).',
        },
        type: {
          type: 'string',
          enum: [...MEDIA_TYPE_ENUM],
          description: 'Asset type override; auto-detected from Content-Type / URL extension when omitted.',
        },
        projectId: {
          type: 'string',
          description: 'Ignored because OpenChatCut uses the active project.',
        },
      },
      required: ['url'],
    },
  },
  {
    name: 'push_asset',
    description: [
      'Register a public http(s) media URL as a project asset.',
      'filePath = public URL (string or array). Local-dev downloads into /media/uploads when possible.',
      'type may be motion-graphic (with duration / durationInFrames / properties). effect/transition types are not pool media here.',
      'Do NOT pass local filesystem paths. Returns { failed, succeeded, results: [{ assetId, name, type, success } | { error, success:false }] }.',
    ].join(' '),
    input_schema: {
      type: 'object',
      properties: {
        filePath: {
          description: 'Public http(s) media URL or array of URLs. Local paths are not accepted.',
        },
        name: {
          type: 'string',
          description: 'Override display name. Ignored for batch (>1 filePath).',
        },
        type: {
          type: 'string',
          enum: [...PUSH_TYPE_ENUM],
          description: 'Asset type override; auto-detected from extension when omitted.',
        },
        duration: {
          type: 'number',
          description: 'Duration in seconds (motion-graphic if durationInFrames omitted; also media fallback).',
        },
        durationInFrames: {
          type: 'number',
          description: 'Duration in frames at timeline fps (motion-graphic alternative to duration).',
        },
        width: { type: 'number' },
        height: { type: 'number' },
        properties: {
          type: 'array',
          description: 'Motion-graphic editable properties (objects with key, label, type, defaultValue).',
          items: {},
        },
        projectId: {
          type: 'string',
          description: 'Ignored because OpenChatCut uses the active project.',
        },
      },
      required: ['filePath'],
    },
  },
  {
    name: 'import_url_asset',
    description: [
      'Legacy alias of push_asset: register a public http(s) media URL as a project asset.',
      'Prefer download_media to fetch into the library or push_asset to register a URL. Same local behaviour.',
    ].join(' '),
    input_schema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Public http(s) URL of the media file.' },
        name: { type: 'string', description: 'Display name; defaults to the URL filename.' },
        kind: {
          type: 'string',
          enum: ['video', 'image', 'audio'],
          description: 'Override kind detection when the URL extension is ambiguous.',
        },
      },
      required: ['url'],
    },
  },
];

export const URL_IMPORT_TOOL_NAMES = new Set(URL_IMPORT_TOOL_SCHEMAS.map((tool) => tool.name));
