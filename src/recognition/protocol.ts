import type { PreprocessResult, PreprocessStroke } from './preprocess'
import type { SymbolSet } from './vocab'

export interface EngineConfig {
  encoderUrl: string
  decoderUrl: string
  vocabUrl: string
  ortBaseUrl: string
  beamWidth: number
  maxDecodeSteps: number
  symbols: SymbolSet
  threads: number
  lengthPenalty?: number
}
export interface WireCandidate {
  latex: string
  tokenProbs: number[]
  confidence: number
  score: number
}
export type WorkerRequest =
  | { type: 'init'; config: EngineConfig }
  | { type: 'recognize'; id: number; strokes?: PreprocessStroke[]; input?: PreprocessResult }
  | { type: 'cancel'; id: number }
  | { type: 'pause'; on: boolean }
export type WorkerResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; ms: number; offscreen: boolean; threads: number }
  | { type: 'init-error'; message: string }
  | { type: 'result'; id: number; candidates: WireCandidate[]; preprocessMs: number; encoderMs: number; decoderMs: number; totalMs: number }
  | { type: 'cancelled'; id: number }
  | { type: 'error'; id: number; message: string }
