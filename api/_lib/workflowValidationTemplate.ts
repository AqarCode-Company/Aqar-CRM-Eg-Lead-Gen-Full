import type { JsonRecord } from './workflows.js';

/** Example content, kept as data so the workflow engine never branches on this template's key. */
export const PROBLEM_VALIDATION_TEMPLATE: JsonRecord = {
  templateKey: 'problem-validation',
  name: 'Problem validation',
  description: 'A reusable example for stating a problem, collecting evidence, reviewing it and recording a decision.',
  stages: [
    {
      key: 'define-problem',
      name: 'Define the problem',
      position: 0,
      inputSchema: { problem_statement: { type: 'string', required: true, maxLength: 2000 } },
    },
    {
      key: 'collect-evidence',
      name: 'Collect evidence',
      position: 1,
      inputSchema: {
        evidence_summary: { type: 'string', required: true, maxLength: 3000 },
        evidence_source: { type: 'string', required: true, maxLength: 2000 },
        observed_on: { type: 'string', required: true, maxLength: 10 },
      },
    },
    {
      key: 'review-evidence',
      name: 'Review evidence',
      position: 2,
      approvalRequired: true,
      inputSchema: { review_note: { type: 'string', required: true, maxLength: 2000 } },
    },
    {
      key: 'record-decision',
      name: 'Record the decision',
      position: 3,
      terminal: true,
      inputSchema: {
        decision: { type: 'string', required: true, enum: ['validated', 'not_validated'] },
        rationale: { type: 'string', required: true, maxLength: 2000 },
      },
    },
  ],
  transitions: [
    { key: 'problem-defined', from: 'define-problem', to: 'collect-evidence', requiredInputKeys: ['problem_statement'] },
    { key: 'evidence-collected', from: 'collect-evidence', to: 'review-evidence', requiredInputKeys: ['evidence_summary', 'evidence_source', 'observed_on'] },
    { key: 'evidence-approved', from: 'review-evidence', to: 'record-decision' },
  ],
};
