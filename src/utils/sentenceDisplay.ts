import { HIRAGANA, KATAKANA } from '../data/kana'
import type { Sentence } from '../data/sentences'

const KANA_ROMAJI = new Map<string, string>(
  [...HIRAGANA, ...KATAKANA].map(item => [item.kana, item.romaji])
)

const TRAILING_PUNCTUATION = /[。．.,、!?！？]+$/u

const isPunctuation = (char: string) => /[。．.,、!?！？]/u.test(char)

const splitKanaUnits = (text: string) => {
  const units: string[] = []

  for (let index = 0; index < text.length;) {
    const pair = text.slice(index, index + 2)
    if (KANA_ROMAJI.has(pair)) {
      units.push(pair)
      index += 2
      continue
    }

    units.push(text[index])
    index += 1
  }

  return units
}

const lastVowel = (value: string) => {
  const match = value.match(/[aeiou]$/i)
  return match?.[0] ?? ''
}

const applyLongVowelMark = (value: string) => {
  const vowel = lastVowel(value)
  return vowel ? `${value}${vowel}` : value
}

const romanizeUnit = (unit: string, previous: string, doubleNext: boolean) => {
  if (isPunctuation(unit)) return { romaji: '', doubleNext, nextPrevious: previous }
  if (unit === 'っ' || unit === 'ッ') return { romaji: '', doubleNext: true, nextPrevious: previous }
  if (unit === 'ー') return { romaji: applyLongVowelMark(previous), doubleNext, nextPrevious: applyLongVowelMark(previous) }

  const base = KANA_ROMAJI.get(unit) ?? unit
  if (!doubleNext) {
    return { romaji: base, doubleNext: false, nextPrevious: base }
  }

  const consonant = base.match(/^[bcdfghjklmnpqrstvwxyz]/i)?.[0] ?? ''
  const romaji = consonant ? `${consonant}${base}` : base
  return { romaji, doubleNext: false, nextPrevious: romaji }
}

export const getSentenceDisplayChunks = (sentence: Sentence) => {
  const romajiTokens = sentence.romaji
    .trim()
    .split(/\s+/)
    .map(token => token.replace(TRAILING_PUNCTUATION, ''))
    .filter(Boolean)

  const japaneseBody = sentence.japanese.replace(TRAILING_PUNCTUATION, '')
  const units = splitKanaUnits(japaneseBody)

  const chunks: string[] = []
  let unitIndex = 0
  let pendingDouble = false

  for (const token of romajiTokens) {
    let currentJapanese = ''
    let currentRomaji = ''

    while (unitIndex < units.length) {
      const unit = units[unitIndex]
      const { romaji, doubleNext } = romanizeUnit(unit, currentRomaji, pendingDouble)
      pendingDouble = doubleNext
      currentJapanese += unit
      currentRomaji += romaji
      unitIndex += 1

      if (currentRomaji === token) {
        break
      }

      if (!token.startsWith(currentRomaji)) {
        break
      }

      if (isPunctuation(unit)) {
        break
      }
    }

    if (currentJapanese) {
      chunks.push(currentJapanese)
    }
  }

  if (unitIndex < units.length) {
    chunks.push(units.slice(unitIndex).join(''))
  }

  return chunks.length > 0 ? chunks : [sentence.japanese]
}
