import type {
  AgentResult,
  DamageAssessment,
  DamageCategory,
  SeverityLevel,
} from '../../src/types/disaster.ts';
import type { AiVisualFinding } from '../schemas/aiSchemas.ts';

function mapCategoryToSeverity(category: DamageCategory): SeverityLevel {
  switch (category) {
    case 'Severe':
      return 'critical';
    case 'Moderate':
      return 'high';
    case 'Low':
      return 'moderate';
    case 'No obvious damage':
      return 'low';
    default:
      return 'unknown';
  }
}

export async function runDamageAssessmentAgent(params: {
  visualFinding: AiVisualFinding;
}): Promise<AgentResult<DamageAssessment>> {
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();

  const { visualFinding } = params;
  const damageCategory = visualFinding.damageCategory;
  const severity = mapCategoryToSeverity(damageCategory);

  const limitations = [
    ...visualFinding.limitations,
    'Assessment is derived from external visible imagery only; hidden structural or interior damage cannot be verified.',
  ];

  const warnings: string[] = [];
  if (damageCategory === 'Unknown / insufficient evidence') {
    warnings.push('Visual evidence was insufficient to assign a conclusive damage category.');
  }
  if (visualFinding.damageConfidence < 0.6) {
    warnings.push(
      `Low visual confidence (${Math.round(visualFinding.damageConfidence * 100)}%). Ground verification advised.`
    );
  }

  const assessment: DamageAssessment = {
    damageCategory,
    severity,
    affectedInfrastructure: visualFinding.affectedInfrastructure,
    evidence:
      visualFinding.damageEvidence.length > 0
        ? visualFinding.damageEvidence
        : [visualFinding.sceneSummary],
    confidence: Number(visualFinding.damageConfidence.toFixed(2)),
    limitations,
  };

  const endMs = Date.now();
  return {
    agentId: 'agent-2-damage-assess',
    agentName: 'Damage Assessment Agent',
    roleDescription:
      'Categorizes visible structural and hazard damage with explicit evidence and limitations.',
    status: warnings.length > 0 ? 'warning' : 'completed',
    startTime,
    completionTime: new Date(endMs).toISOString(),
    durationMs: endMs - startMs,
    result: assessment,
    warnings,
    errors: [],
  };
}
