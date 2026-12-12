import { SEVERITIES, TIME_TO_FIX } from '../types';

/**
 * One JSON Schema shared by every provider. It is written to satisfy the
 * strictest dialect (OpenAI strict mode): every property is required and
 * every object sets additionalProperties: false. Optional values are nullable.
 */
const source = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string', description: 'Title of the source document.' },
    url: { type: 'string', description: 'Direct URL to the source.' },
  },
  required: ['title', 'url'],
} as const;

const sources = {
  type: 'array',
  description: 'Credible, authoritative sources (OWASP, CIS, NIST, official vendor docs).',
  items: source,
} as const;

const severity = { type: 'string', enum: [...SEVERITIES] } as const;
const timeToFix = { type: 'string', enum: [...TIME_TO_FIX] } as const;

export const analysisJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    vulnerabilities: {
      type: 'array',
      description: 'Security vulnerabilities found in the code and IaC files.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          fileName: { type: 'string', description: 'Repository path of the affected file.' },
          line: {
            anyOf: [{ type: 'integer' }, { type: 'null' }],
            description: 'Approximate line number, or null if not applicable.',
          },
          severity,
          description: { type: 'string', description: 'Clear description of the issue and its impact.' },
          recommendation: {
            type: 'string',
            description: 'Actionable fix, including a secure code example where applicable.',
          },
          timeToFix,
          sources,
        },
        required: ['fileName', 'line', 'severity', 'description', 'recommendation', 'timeToFix', 'sources'],
      },
    },
    holisticRecommendations: {
      type: 'array',
      description: 'High-level recommendations for the overall security posture.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string' },
          description: { type: 'string' },
          sources,
        },
        required: ['title', 'description', 'sources'],
      },
    },
    executiveSummary: {
      type: 'object',
      additionalProperties: false,
      properties: {
        overview: { type: 'string', description: 'Security posture overview for a leadership audience.' },
        prioritizedActions: {
          type: 'array',
          description: 'Actions ranked from most to least important (Risk = Impact x Likelihood).',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              rank: { type: 'integer', description: '1 is the highest priority.' },
              title: { type: 'string', description: 'Short, scannable title.' },
              vulnerabilityDescription: { type: 'string' },
              fileName: { type: 'string' },
              riskRationale: { type: 'string', description: 'Why this rank, using Impact x Likelihood.' },
              severity,
              timeToFix,
            },
            required: [
              'rank',
              'title',
              'vulnerabilityDescription',
              'fileName',
              'riskRationale',
              'severity',
              'timeToFix',
            ],
          },
        },
      },
      required: ['overview', 'prioritizedActions'],
    },
  },
  required: ['vulnerabilities', 'holisticRecommendations', 'executiveSummary'],
} as const;
