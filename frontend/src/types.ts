export type ClassName = 'Benign' | 'Early' | 'Pre' | 'Pro'
export type Probs = Record<ClassName, number>

export interface ModelResult {
  predicted_class: ClassName
  confidence: number
  all_probabilities: Probs
}

export interface PredictResponse {
  message?: string
  case_id?: number | null
  consensus_stage: ClassName
  flag: string
  reason: string | null
  model_results: Record<'EfficientNetB3' | 'MobileNetV3Large' | 'Xception_BiGRU', ModelResult>
  mc_dropout: {
    overall_uncertainty: number
    uncertainty_label: string
    n_passes: number
    entropy_bits: number
    mean_probabilities: Probs
    per_class_uncertainty: Probs
    samples: number[][]
  }
  agreement: { all_agree: boolean; all_confident: boolean; low_uncertainty: boolean }
  gradcam_images: Record<string, string>
}