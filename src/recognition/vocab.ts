export interface Vocab {
  word2idx: Record<string, number>
  idx2word: Record<string, string>
  special_tokens: { pad: number; sos: number; eos: number }
  vocab_size: number
}
export type SymbolSet = 'arithmetic' | 'extended' | 'full'
const ARITHMETIC = ['0','1','2','3','4','5','6','7','8','9','+','-','\\times','\\div','/','\\cdot','.','=','(',')','\\frac','^','{','}']
const EXTENDED = [...ARITHMETIC,'x','y','\\sqrt','\\pi','\\sin','\\cos','\\tan','\\log','e']
export function allowedIds(vocab: Vocab, set: SymbolSet): Set<number> | null {
  const symbols = set === 'full' ? null : set === 'extended' ? EXTENDED : ARITHMETIC
  if (!symbols) return null
  const ids = new Set<number>()
  for (const symbol of symbols) {
    const id = vocab.word2idx[symbol]
    if (id !== undefined) ids.add(id)
  }
  return ids
}
export function idsToLatex(ids: readonly number[], vocab: Vocab): string {
  const { sos, eos, pad } = vocab.special_tokens
  return ids.filter(id => id !== sos && id !== eos && id !== pad).map(id => vocab.idx2word[String(id)]).filter(Boolean).join(' ')
}
