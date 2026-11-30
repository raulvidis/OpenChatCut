import type { AgentToolSchema } from '../../tool-schema';


export const INSTALL_SKILL_TOOL_SCHEMAS: AgentToolSchema[] = [
  {
    name: 'install_skill',
    description: 'Install a skill repo from GitHub into the local skills directory (~/.openchatcut/skills/<slug>/), fully installing SKILL.md and its references/scripts/assets/examples. After install, the Library "Skills" panel shows it automatically; activate it with /skill:<slug> or from the panel. repo accepts a GitHub URL or owner/repo (e.g. "Jane-xiaoer/paper-collage-ad-codex"). slug is optional, defaulting to SKILL.md\'s name or the repo name.',
    input_schema: {
      type: 'object',
      properties: {
        repo: { type: 'string', description: 'GitHub repo: full URL (https://github.com/owner/repo) or owner/repo' },
        slug: { type: 'string', description: 'Optional: install directory name (must be kebab-case); defaults to the SKILL.md frontmatter name or the repo name' },
      },
      required: ['repo'],
    },
  },
];

export const INSTALL_SKILL_TOOL_NAMES = new Set(INSTALL_SKILL_TOOL_SCHEMAS.map((t) => t.name));
