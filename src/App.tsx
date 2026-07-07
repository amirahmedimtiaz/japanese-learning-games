import { useState, useCallback, useEffect } from 'react'
import { HIRAGANA, KATAKANA, Kana } from './data/kana'
import { ALL_WORDS, Word, getSentenceSyncedWords } from './data/words'
import { COMMON_SENTENCES, Sentence } from './data/sentences'
import { getSentenceDisplayChunks } from './utils/sentenceDisplay'
import { playKanaSound, playFeedbackSound } from './utils/audio'
import {
  updateLearningProgress,
  getSmartSelection,
  getLearningHistory,
  getKanaProgressKey,
  getVocabReadingProgressKey,
  getVocabMeaningProgressKey,
  getSentenceReadingProgressKey,
  getSentenceMeaningProgressKey,
  getProgressEntry,
  type LearningHistory,
  type ProgressData,
} from './utils/progress'
import './index.css'

type GameMode =
  | 'HIRAGANA'
  | 'KATAKANA'
  | 'VOCAB_HIRAGANA'
  | 'VOCAB_KATAKANA'
  | 'VOCAB_HIRAGANA_TEST'
  | 'VOCAB_KATAKANA_TEST'
  | 'SENTENCES'
type Screen = 'HOME' | 'QUIZ' | 'RESULT' | 'STATS' | 'REFERENCE'
type QuizStep = 'ROMAJI' | 'MEANING'

const getAccuracyPercent = (progress?: ProgressData) => (
  progress && progress.total > 0
    ? Math.round((progress.correct / progress.total) * 100)
    : 0
)

const shuffleDeck = <T,>(items: T[]) => {
  const deck = [...items]

  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[deck[index], deck[swapIndex]] = [deck[swapIndex], deck[index]]
  }

  return deck
}

const isTestMode = (gameMode: GameMode) => gameMode === 'VOCAB_HIRAGANA_TEST' || gameMode === 'VOCAB_KATAKANA_TEST'

const isVocabLearningMode = (gameMode: GameMode) => gameMode === 'VOCAB_HIRAGANA' || gameMode === 'VOCAB_KATAKANA'

const getVocabItems = (gameMode: GameMode) => {
  const type = gameMode.includes('HIRAGANA') ? 'HIRAGANA' : 'KATAKANA'
  return ALL_WORDS.filter(word => word.type === type)
}

const getSeenVocabItems = (gameMode: GameMode) => {
  const type = gameMode.includes('HIRAGANA') ? 'HIRAGANA' : 'KATAKANA'
  const history = getLearningHistory()

  return ALL_WORDS.filter(word => {
    if (word.type !== type) return false

    return Boolean(
      getProgressEntry(history, getVocabReadingProgressKey(word.japanese), word.japanese) ||
      getProgressEntry(history, getVocabMeaningProgressKey(word.japanese), word.japanese)
    )
  })
}

function App() {
  const [screen, setScreen] = useState<Screen>('HOME')
  const [mode, setMode] = useState<GameMode>('HIRAGANA')
  const [currentQuestion, setCurrentQuestion] = useState<Kana | Word | Sentence | null>(null)
  const [options, setOptions] = useState<string[]>([])
  const [score, setScore] = useState(0)
  const [totalQuestions, setTotalQuestions] = useState(0)
  const [feedback, setFeedback] = useState<{ isCorrect: boolean; message: string } | null>(null)
  const [progress, setProgress] = useState(0)
  const [quizStep, setQuizStep] = useState<QuizStep>('ROMAJI')
  const [history, setHistory] = useState<LearningHistory>({})
  const [refTab, setRefTab] = useState<'HIRAGANA' | 'KATAKANA'>('HIRAGANA')
  const [statsTab, setStatsTab] = useState<'HIRAGANA' | 'KATAKANA' | 'VOCAB_HIRAGANA' | 'VOCAB_KATAKANA' | 'SENTENCES'>('HIRAGANA')
  const [showMemorizedOnly, setShowMemorizedOnly] = useState(false)
  const [quizDeck, setQuizDeck] = useState<Word[]>([])
  const [quizDeckIndex, setQuizDeckIndex] = useState(0)

  useEffect(() => {
    if (screen === 'STATS' || screen === 'HOME') {
      setHistory(getLearningHistory())
    }
  }, [screen])

  const generateQuestion = useCallback((gameMode: GameMode, step: QuizStep = 'ROMAJI', deckOverride?: Word[], deckIndexOverride?: number) => {
    let data: (Kana | Word | Sentence)[] = []
    let correctValue = ''
    const vocabItems = getVocabItems(gameMode)
    const isVocab = isVocabLearningMode(gameMode) || isTestMode(gameMode)
    const isSentence = gameMode === 'SENTENCES'
    setQuizStep(step)

    if (gameMode === 'HIRAGANA') {
      data = HIRAGANA
    } else if (gameMode === 'KATAKANA') {
      data = KATAKANA
    } else if (isSentence) {
      data = COMMON_SENTENCES
    } else {
      data = vocabItems
    }

    const testDeck = deckOverride ?? quizDeck
    const testDeckIndex = deckIndexOverride ?? quizDeckIndex

    const randomItem = step === 'ROMAJI'
      ? isTestMode(gameMode)
        ? testDeck[testDeckIndex]
        : isVocab
        ? getSmartSelection(data as Word[], word => [
          { key: getVocabReadingProgressKey(word.japanese), legacyKey: word.japanese },
          { key: getVocabMeaningProgressKey(word.japanese), legacyKey: word.japanese },
        ])
        : isSentence
          ? getSmartSelection(data as Sentence[], sentence => [
            { key: getSentenceReadingProgressKey(sentence.id), legacyKey: sentence.japanese },
            { key: getSentenceMeaningProgressKey(sentence.id), legacyKey: sentence.japanese },
          ])
        : getSmartSelection(data as Kana[], kana => ({
          key: getKanaProgressKey(kana.kana),
          legacyKey: kana.kana,
        }))
      : currentQuestion!

    if (isVocab) {
      const word = randomItem as Word
      if (step === 'ROMAJI') {
        correctValue = word.romaji
        const incorrectOptions = data
          .filter(w => (w as Word).romaji !== word.romaji)
          .sort(() => 0.5 - Math.random())
          .slice(0, 3)
          .map(w => (w as Word).romaji)
        setOptions([...incorrectOptions, correctValue].sort(() => 0.5 - Math.random()))
      } else {
        correctValue = word.meaning
        const incorrectOptions = data
          .filter(w => (w as Word).meaning !== word.meaning)
          .sort(() => 0.5 - Math.random())
          .slice(0, 3)
          .map(w => (w as Word).meaning)
        setOptions([...incorrectOptions, correctValue].sort(() => 0.5 - Math.random()))
      }
    } else if (isSentence) {
      const sentence = randomItem as Sentence
      if (step === 'ROMAJI') {
        correctValue = sentence.romaji
        const incorrectOptions = data
          .filter(item => (item as Sentence).romaji !== sentence.romaji)
          .sort(() => 0.5 - Math.random())
          .slice(0, 3)
          .map(item => (item as Sentence).romaji)
        setOptions([...incorrectOptions, correctValue].sort(() => 0.5 - Math.random()))
      } else {
        correctValue = sentence.meaning
        const incorrectOptions = data
          .filter(item => (item as Sentence).meaning !== sentence.meaning)
          .sort(() => 0.5 - Math.random())
          .slice(0, 3)
          .map(item => (item as Sentence).meaning)
        setOptions([...incorrectOptions, correctValue].sort(() => 0.5 - Math.random()))
      }
    } else {
      const kana = randomItem as Kana
      correctValue = kana.romaji
      const incorrectOptions = data
        .filter(k => (k as Kana).romaji !== kana.romaji)
        .sort(() => 0.5 - Math.random())
        .slice(0, 3)
        .map(k => (k as Kana).romaji)
      setOptions([...incorrectOptions, correctValue].sort(() => 0.5 - Math.random()))
    }
    
    if (step === 'ROMAJI') setCurrentQuestion(randomItem)
    setFeedback(null)
  }, [currentQuestion, quizDeck, quizDeckIndex])

  const startQuiz = (selectedMode: GameMode) => {
    setMode(selectedMode)
    setScreen('QUIZ')
    setScore(0)
    setProgress(0)

    if (isTestMode(selectedMode)) {
      const seenItems = getSeenVocabItems(selectedMode)

      if (seenItems.length === 0) {
        window.alert('Practice some words first. The test only uses words you have already seen.')
        setScreen('HOME')
        return
      }

      const deck = shuffleDeck(seenItems)
      setQuizDeck(deck)
      setQuizDeckIndex(0)
      setTotalQuestions(deck.length * 2)
      generateQuestion(selectedMode, 'ROMAJI', deck, 0)
      return
    }

    setQuizDeck([])
    setQuizDeckIndex(0)
    setTotalQuestions(10)
    generateQuestion(selectedMode, 'ROMAJI')
  }

  const handleAnswer = (selectedOption: string) => {
    if (feedback) return

    let isCorrect = false
    let correctAnswer = ''
    let japanese = ''
    let progressKey = ''
    let legacyProgressKey: string | undefined
    const isTwoStepMode = isVocabLearningMode(mode) || isTestMode(mode) || mode === 'SENTENCES'
    const isVocabMode = isVocabLearningMode(mode) || isTestMode(mode)
    const isTestQuizMode = isTestMode(mode)

    if (isVocabMode) {
      const word = currentQuestion as Word
      japanese = word.japanese
      legacyProgressKey = word.japanese
      if (quizStep === 'ROMAJI') {
        correctAnswer = word.romaji
        isCorrect = selectedOption === correctAnswer
        progressKey = getVocabReadingProgressKey(word.japanese)
      } else {
        correctAnswer = word.meaning
        isCorrect = selectedOption === correctAnswer
        progressKey = getVocabMeaningProgressKey(word.japanese)
      }
    } else if (mode === 'SENTENCES') {
      const sentence = currentQuestion as Sentence
      japanese = sentence.japanese
      legacyProgressKey = sentence.japanese
      if (quizStep === 'ROMAJI') {
        correctAnswer = sentence.romaji
        isCorrect = selectedOption === correctAnswer
        progressKey = getSentenceReadingProgressKey(sentence.id)
      } else {
        correctAnswer = sentence.meaning
        isCorrect = selectedOption === correctAnswer
        progressKey = getSentenceMeaningProgressKey(sentence.id)
      }
    } else {
      const kana = currentQuestion as Kana
      correctAnswer = kana.romaji
      isCorrect = selectedOption === correctAnswer
      japanese = kana.kana
      progressKey = getKanaProgressKey(kana.kana)
      legacyProgressKey = kana.kana
    }

    // Persist learning progress
    updateLearningProgress(progressKey, isCorrect, legacyProgressKey)

    if (mode === 'SENTENCES' && isCorrect) {
      const sentence = currentQuestion as Sentence
      const syncedWords = getSentenceSyncedWords(sentence.japanese)

      syncedWords.forEach(word => {
        const wordReadingKey = getVocabReadingProgressKey(word.japanese)
        const wordMeaningKey = getVocabMeaningProgressKey(word.japanese)

        if (quizStep === 'ROMAJI') {
          updateLearningProgress(wordReadingKey, true, word.japanese)
        } else {
          updateLearningProgress(wordMeaningKey, true, word.japanese)
        }
      })
    }

    playFeedbackSound()
    if (isCorrect || !isVocabMode) {
      playKanaSound(japanese)
    }

    if (isCorrect) {
      if (!isTwoStepMode || quizStep === 'MEANING') {
        setScore(s => s + 1)
        setFeedback({ isCorrect: true, message: 'Correct!' })
      } else {
        setFeedback({ isCorrect: true, message: 'Great! Now, what does it mean?' })
      }
    } else {
      setFeedback({ isCorrect: false, message: `Incorrect. It's "${correctAnswer}"` })
    }

    if (isTestQuizMode || !isTwoStepMode || quizStep === 'MEANING' || !isCorrect) {
      setProgress(p => p + 1)
    }
  }


  const nextQuestion = useCallback(() => {
    if (feedback?.isCorrect && (isVocabLearningMode(mode) || isTestMode(mode) || mode === 'SENTENCES') && quizStep === 'ROMAJI') {
      generateQuestion(mode, 'MEANING')
    } else {
      if (progress >= totalQuestions) {
        setScreen('RESULT')
      } else {
        if (isTestMode(mode)) {
          if (quizStep === 'MEANING') {
            const nextIndex = quizDeckIndex + 1
            setQuizDeckIndex(nextIndex)

            if (nextIndex >= quizDeck.length) {
              setScreen('RESULT')
            } else {
              generateQuestion(mode, 'ROMAJI', quizDeck, nextIndex)
            }
          } else {
            generateQuestion(mode, 'ROMAJI', quizDeck, quizDeckIndex)
          }
        } else {
          generateQuestion(mode, 'ROMAJI')
        }
      }
    }
  }, [progress, totalQuestions, mode, generateQuestion, feedback, quizStep, quizDeck, quizDeckIndex])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && feedback) {
        nextQuestion()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [feedback, nextQuestion])

  const resetGame = () => {
    setScreen('HOME')
    setScore(0)
    setProgress(0)
    setQuizDeck([])
    setQuizDeckIndex(0)
  }

  const getDisplayValue = () => {
    if (!currentQuestion) return ''
    return 'kana' in currentQuestion ? currentQuestion.kana : currentQuestion.japanese
  }

  const getSentenceDisplayValue = (sentence: Sentence) => (
    getSentenceDisplayChunks(sentence).join(' ')
  )

  const getKanaProgress = (item: Kana) => (
    getProgressEntry(history, getKanaProgressKey(item.kana), item.kana)
  )

  const getVocabReadingProgress = (item: Word) => (
    getProgressEntry(history, getVocabReadingProgressKey(item.japanese), item.japanese)
  )

  const getVocabMeaningProgress = (item: Word) => (
    getProgressEntry(history, getVocabMeaningProgressKey(item.japanese), item.japanese)
  )

  const getSentenceReadingProgress = (item: Sentence) => (
    getProgressEntry(history, getSentenceReadingProgressKey(item.id), item.japanese)
  )

  const getSentenceMeaningProgress = (item: Sentence) => (
    getProgressEntry(history, getSentenceMeaningProgressKey(item.id), item.japanese)
  )

  const hiraganaProgress = HIRAGANA
    .map(item => ({ item, progress: getKanaProgress(item) }))
    .filter((entry): entry is { item: Kana; progress: ProgressData } => Boolean(entry.progress))

  const katakanaProgress = KATAKANA
    .map(item => ({ item, progress: getKanaProgress(item) }))
    .filter((entry): entry is { item: Kana; progress: ProgressData } => Boolean(entry.progress))

  const vocabProgress = ALL_WORDS
    .map(item => ({
      item,
      reading: getVocabReadingProgress(item),
      meaning: getVocabMeaningProgress(item),
    }))
    .filter(({ reading, meaning }) => reading || meaning)

  const sentenceProgress = COMMON_SENTENCES
    .map(item => ({
      item,
      reading: getSentenceReadingProgress(item),
      meaning: getSentenceMeaningProgress(item),
    }))
    .filter(({ reading, meaning }) => reading || meaning)

  const trackedProgress = [
    ...hiraganaProgress.map(({ progress }) => progress),
    ...katakanaProgress.map(({ progress }) => progress),
    ...vocabProgress.flatMap(({ reading, meaning }) => [reading, meaning].filter(Boolean) as ProgressData[]),
    ...sentenceProgress.flatMap(({ reading, meaning }) => [reading, meaning].filter(Boolean) as ProgressData[]),
  ]
  const totalTrials = trackedProgress.reduce((acc, curr) => acc + curr.total, 0)
  const totalCorrect = trackedProgress.reduce((acc, curr) => acc + curr.correct, 0)
  const overallAccuracy = totalTrials > 0 ? Math.round((totalCorrect / totalTrials) * 100) : 0

  // Vocabulary stats (separated by type)
  const hiraganaVocabProgress = vocabProgress.filter(entry => entry.item.type === 'HIRAGANA')
  const totalVocabHiragana = ALL_WORDS.filter(w => w.type === 'HIRAGANA').length
  const vocabHiraganaSeen = hiraganaVocabProgress.length
  const vocabHiraganaMemorized = hiraganaVocabProgress.filter(
    ({ reading, meaning }) =>
      reading && meaning && reading.streak >= 3 && meaning.streak >= 3
  ).length

  const katakanaVocabProgress = vocabProgress.filter(entry => entry.item.type === 'KATAKANA')
  const totalVocabKatakana = ALL_WORDS.filter(w => w.type === 'KATAKANA').length
  const vocabKatakanaSeen = katakanaVocabProgress.length
  const vocabKatakanaMemorized = katakanaVocabProgress.filter(
    ({ reading, meaning }) =>
      reading && meaning && reading.streak >= 3 && meaning.streak >= 3
  ).length

  const totalSentences = COMMON_SENTENCES.length
  const sentenceSeen = sentenceProgress.length
  const sentenceMemorized = sentenceProgress.filter(
    ({ reading, meaning }) =>
      reading && meaning && reading.streak >= 3 && meaning.streak >= 3
  ).length


  // Kana stats
  const totalHiragana = HIRAGANA.length
  const hiraganaSeen = hiraganaProgress.length
  const hiraganaMemorized = hiraganaProgress.filter(({ progress }) => progress.streak >= 3).length

  const totalKatakana = KATAKANA.length
  const katakanaSeen = katakanaProgress.length
  const katakanaMemorized = katakanaProgress.filter(({ progress }) => progress.streak >= 3).length

  // Filtered lists for display
  const displayedHiragana = showMemorizedOnly
    ? hiraganaProgress.filter(({ progress }) => progress.streak >= 3)
    : hiraganaProgress

  const displayedKatakana = showMemorizedOnly
    ? katakanaProgress.filter(({ progress }) => progress.streak >= 3)
    : katakanaProgress

  const displayedHiraganaVocab = showMemorizedOnly
    ? hiraganaVocabProgress.filter(({ reading, meaning }) => reading && meaning && reading.streak >= 3 && meaning.streak >= 3)
    : hiraganaVocabProgress

  const displayedKatakanaVocab = showMemorizedOnly
    ? katakanaVocabProgress.filter(({ reading, meaning }) => reading && meaning && reading.streak >= 3 && meaning.streak >= 3)
    : katakanaVocabProgress

  const displayedSentences = showMemorizedOnly
    ? sentenceProgress.filter(({ reading, meaning }) => reading && meaning && reading.streak >= 3 && meaning.streak >= 3)
    : sentenceProgress

  const isSentenceMode = mode === 'SENTENCES'
  const isVocabMode = isVocabLearningMode(mode) || isTestMode(mode)
  const isTwoStepMode = isVocabLearningMode(mode) || isTestMode(mode) || isSentenceMode



  return (
    <div className="container">
      {screen === 'HOME' && (
        <div className="home-screen">
          <h1 className="home-title">Kana Quest</h1>
          <p>Master Japanese characters and vocabulary.</p>
          
          <div style={{ marginTop: '20px', display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button className="btn-outline" onClick={() => setScreen('STATS')}>My Stats</button>
            <button className="btn-outline" onClick={() => setScreen('REFERENCE')}>Reference</button>
          </div>

          <div className="mode-selector">
            <h3 style={{ marginTop: '20px' }}>Beginner: Characters</h3>
            <button className="btn-primary" onClick={() => startQuiz('HIRAGANA')}>Learn Hiragana</button>
            <button className="btn-outline" onClick={() => startQuiz('KATAKANA')}>Learn Katakana</button>
            
            <h3 style={{ marginTop: '30px' }}>Hard Mode: Vocabulary</h3>
            <button className="btn-primary" style={{ backgroundColor: '#ff9600', boxShadow: '0 4px 0 #cc7800' }} onClick={() => startQuiz('VOCAB_HIRAGANA')}>Hiragana Words</button>
            <button className="btn-outline" style={{ color: '#ff9600', borderColor: '#ff9600' }} onClick={() => startQuiz('VOCAB_KATAKANA')}>Katakana Words</button>

            <h3 style={{ marginTop: '30px' }}>Test: Vocabulary</h3>
            <button className="btn-primary" style={{ backgroundColor: '#e84d6d', boxShadow: '0 4px 0 #b63a55' }} onClick={() => startQuiz('VOCAB_HIRAGANA_TEST')}>Test Hiragana Words</button>
            <button className="btn-outline" style={{ color: '#e84d6d', borderColor: '#e84d6d' }} onClick={() => startQuiz('VOCAB_KATAKANA_TEST')}>Test Katakana Words</button>

            <h3 style={{ marginTop: '30px' }}>Conversation: Sentences</h3>
            <button className="btn-primary" style={{ backgroundColor: '#2a7fff', boxShadow: '0 4px 0 #1f5fbf' }} onClick={() => startQuiz('SENTENCES')}>Learn Sentences</button>
          </div>
        </div>
      )}

      {screen === 'STATS' && (
        <div className="home-screen">
          <h1 className="home-title">My Learning Stats</h1>
          
          <div className="stats-grid">
            <div className="stat-box">
              <div className="stat-value">{vocabHiraganaSeen} / {totalVocabHiragana}</div>
              <div className="stat-label" style={{ marginBottom: '4px' }}>Hiragana Words Seen</div>
              <div style={{ fontSize: '12px', color: '#777' }}>({vocabHiraganaMemorized} memorized)</div>
            </div>
            <div className="stat-box">
              <div className="stat-value">{vocabKatakanaSeen} / {totalVocabKatakana}</div>
              <div className="stat-label" style={{ marginBottom: '4px' }}>Katakana Words Seen</div>
              <div style={{ fontSize: '12px', color: '#777' }}>({vocabKatakanaMemorized} memorized)</div>
            </div>
            <div className="stat-box">
              <div className="stat-value">{hiraganaSeen + katakanaSeen} / {totalHiragana + totalKatakana}</div>
              <div className="stat-label">Kana Characters Seen</div>
            </div>
            <div className="stat-box">
              <div className="stat-value">{sentenceSeen} / {totalSentences}</div>
              <div className="stat-label" style={{ marginBottom: '4px' }}>Sentences Seen</div>
              <div style={{ fontSize: '12px', color: '#777' }}>({sentenceMemorized} memorized)</div>
            </div>
            <div className="stat-box">
              <div className="stat-value">{overallAccuracy}%</div>
              <div className="stat-label">Accuracy</div>
            </div>
          </div>

          <div className="tabs">
            <button className={`tab-btn ${statsTab === 'HIRAGANA' ? 'active' : ''}`} onClick={() => setStatsTab('HIRAGANA')}>Hiragana</button>
            <button className={`tab-btn ${statsTab === 'KATAKANA' ? 'active' : ''}`} onClick={() => setStatsTab('KATAKANA')}>Katakana</button>
            <button className={`tab-btn ${statsTab === 'VOCAB_HIRAGANA' ? 'active' : ''}`} onClick={() => setStatsTab('VOCAB_HIRAGANA')}>Hiragana Words</button>
            <button className={`tab-btn ${statsTab === 'VOCAB_KATAKANA' ? 'active' : ''}`} onClick={() => setStatsTab('VOCAB_KATAKANA')}>Katakana Words</button>
            <button className={`tab-btn ${statsTab === 'SENTENCES' ? 'active' : ''}`} onClick={() => setStatsTab('SENTENCES')}>Sentences</button>
          </div>

          <div className="card" style={{ padding: '16px', maxHeight: '50vh', overflowY: 'auto', textAlign: 'left' }}>
            {statsTab === 'HIRAGANA' && (
              <>
                <h4 style={{ marginBottom: '10px' }}>Hiragana Characters</h4>
                <div className="stats-summary-card">
                  <div className="stats-summary-row">
                    <span>Hiragana Seen:</span>
                    <span>{hiraganaSeen} / {totalHiragana} ({totalHiragana > 0 ? Math.round((hiraganaSeen / totalHiragana) * 100) : 0}%)</span>
                  </div>
                  <div className="stats-progress-container">
                    <div className="stats-progress-bar seen" style={{ width: `${totalHiragana > 0 ? (hiraganaSeen / totalHiragana) * 100 : 0}%` }} />
                  </div>
                  
                  <div className="stats-summary-row" style={{ marginTop: '8px' }}>
                    <span>Hiragana Memorized:</span>
                    <span>{hiraganaMemorized} / {totalHiragana} ({totalHiragana > 0 ? Math.round((hiraganaMemorized / totalHiragana) * 100) : 0}%)</span>
                  </div>
                  <div className="stats-progress-container">
                    <div className="stats-progress-bar memorized" style={{ width: `${totalHiragana > 0 ? (hiraganaMemorized / totalHiragana) * 100 : 0}%` }} />
                  </div>
                  <div className="stats-footnote">
                    * Memorized estimate: characters with correct streak of 3 or more.
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', marginTop: '10px' }}>
                  <h5 style={{ margin: 0, color: '#555', fontSize: '15px' }}>
                    {showMemorizedOnly ? 'Memorized Items' : 'All Items Seen'}
                  </h5>
                  <button 
                    className="btn-outline" 
                    style={{ 
                      fontSize: '11px', 
                      padding: '4px 10px', 
                      textTransform: 'none',
                      backgroundColor: showMemorizedOnly ? 'var(--primary)' : 'transparent',
                      color: showMemorizedOnly ? '#fff' : '#777',
                      borderColor: showMemorizedOnly ? 'var(--primary)' : 'var(--border-color)',
                      boxShadow: 'none',
                    }} 
                    onClick={() => setShowMemorizedOnly(!showMemorizedOnly)}
                  >
                    {showMemorizedOnly ? '✓ Showing Memorized Only' : 'Show Memorized Only'}
                  </button>
                </div>

                <div className="difficulty-list">
                  {displayedHiragana.length > 0 ? (
                    displayedHiragana.map(({ item, progress }) => (
                      <div key={item.kana} className="difficulty-item">
                        <span style={{ fontSize: '20px', fontWeight: 'bold' }}>{item.kana} ({item.romaji})</span>
                        <span>{getAccuracyPercent(progress)}% ({progress.total} trials, streak: {progress.streak})</span>
                      </div>
                    ))
                  ) : (
                    <p style={{ textAlign: 'center', color: '#aaa', padding: '20px' }}>
                      {showMemorizedOnly ? 'No memorized Hiragana items yet.' : 'No Hiragana items seen yet.'}
                    </p>
                  )}
                </div>
              </>
            )}

            {statsTab === 'KATAKANA' && (
              <>
                <h4 style={{ marginBottom: '10px' }}>Katakana Characters</h4>
                <div className="stats-summary-card">
                  <div className="stats-summary-row">
                    <span>Katakana Seen:</span>
                    <span>{katakanaSeen} / {totalKatakana} ({totalKatakana > 0 ? Math.round((katakanaSeen / totalKatakana) * 100) : 0}%)</span>
                  </div>
                  <div className="stats-progress-container">
                    <div className="stats-progress-bar seen" style={{ width: `${totalKatakana > 0 ? (katakanaSeen / totalKatakana) * 100 : 0}%` }} />
                  </div>
                  
                  <div className="stats-summary-row" style={{ marginTop: '8px' }}>
                    <span>Katakana Memorized:</span>
                    <span>{katakanaMemorized} / {totalKatakana} ({totalKatakana > 0 ? Math.round((katakanaMemorized / totalKatakana) * 100) : 0}%)</span>
                  </div>
                  <div className="stats-progress-container">
                    <div className="stats-progress-bar memorized" style={{ width: `${totalKatakana > 0 ? (katakanaMemorized / totalKatakana) * 100 : 0}%` }} />
                  </div>
                  <div className="stats-footnote">
                    * Memorized estimate: characters with correct streak of 3 or more.
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', marginTop: '10px' }}>
                  <h5 style={{ margin: 0, color: '#555', fontSize: '15px' }}>
                    {showMemorizedOnly ? 'Memorized Items' : 'All Items Seen'}
                  </h5>
                  <button 
                    className="btn-outline" 
                    style={{ 
                      fontSize: '11px', 
                      padding: '4px 10px', 
                      textTransform: 'none',
                      backgroundColor: showMemorizedOnly ? 'var(--primary)' : 'transparent',
                      color: showMemorizedOnly ? '#fff' : '#777',
                      borderColor: showMemorizedOnly ? 'var(--primary)' : 'var(--border-color)',
                      boxShadow: 'none',
                    }} 
                    onClick={() => setShowMemorizedOnly(!showMemorizedOnly)}
                  >
                    {showMemorizedOnly ? '✓ Showing Memorized Only' : 'Show Memorized Only'}
                  </button>
                </div>

                <div className="difficulty-list">
                  {displayedKatakana.length > 0 ? (
                    displayedKatakana.map(({ item, progress }) => (
                      <div key={item.kana} className="difficulty-item">
                        <span style={{ fontSize: '20px', fontWeight: 'bold' }}>{item.kana} ({item.romaji})</span>
                        <span>{getAccuracyPercent(progress)}% ({progress.total} trials, streak: {progress.streak})</span>
                      </div>
                    ))
                  ) : (
                    <p style={{ textAlign: 'center', color: '#aaa', padding: '20px' }}>
                      {showMemorizedOnly ? 'No memorized Katakana items yet.' : 'No Katakana items seen yet.'}
                    </p>
                  )}
                </div>
              </>
            )}

            {statsTab === 'VOCAB_HIRAGANA' && (
              <>
                <h4 style={{ marginBottom: '10px' }}>Hiragana Vocabulary</h4>
                <div className="stats-summary-card">
                  <div className="stats-summary-row">
                    <span>Words Seen:</span>
                    <span>{vocabHiraganaSeen} / {totalVocabHiragana} ({totalVocabHiragana > 0 ? Math.round((vocabHiraganaSeen / totalVocabHiragana) * 100) : 0}%)</span>
                  </div>
                  <div className="stats-progress-container">
                    <div className="stats-progress-bar seen" style={{ width: `${totalVocabHiragana > 0 ? (vocabHiraganaSeen / totalVocabHiragana) * 100 : 0}%` }} />
                  </div>
                  
                  <div className="stats-summary-row" style={{ marginTop: '8px' }}>
                    <span>Words Memorized:</span>
                    <span>{vocabHiraganaMemorized} / {totalVocabHiragana} ({totalVocabHiragana > 0 ? Math.round((vocabHiraganaMemorized / totalVocabHiragana) * 100) : 0}%)</span>
                  </div>
                  <div className="stats-progress-container">
                    <div className="stats-progress-bar memorized" style={{ width: `${totalVocabHiragana > 0 ? (vocabHiraganaMemorized / totalVocabHiragana) * 100 : 0}%` }} />
                  </div>
                  <div className="stats-footnote">
                    * Memorized estimate: words with correct streak of 3 or more for both reading and meaning.
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', marginTop: '10px' }}>
                  <h5 style={{ margin: 0, color: '#555', fontSize: '15px' }}>
                    {showMemorizedOnly ? 'Memorized Items' : 'All Items Seen'}
                  </h5>
                  <button 
                    className="btn-outline" 
                    style={{ 
                      fontSize: '11px', 
                      padding: '4px 10px', 
                      textTransform: 'none',
                      backgroundColor: showMemorizedOnly ? 'var(--primary)' : 'transparent',
                      color: showMemorizedOnly ? '#fff' : '#777',
                      borderColor: showMemorizedOnly ? 'var(--primary)' : 'var(--border-color)',
                      boxShadow: 'none',
                    }} 
                    onClick={() => setShowMemorizedOnly(!showMemorizedOnly)}
                  >
                    {showMemorizedOnly ? '✓ Showing Memorized Only' : 'Show Memorized Only'}
                  </button>
                </div>

                <div className="difficulty-list">
                  {displayedHiraganaVocab.length > 0 ? (
                    displayedHiraganaVocab.map(({ item, reading, meaning }) => (
                      <div key={item.japanese} className="difficulty-item">
                        <span style={{ fontSize: '18px', fontWeight: 'bold' }}>{item.japanese} ({item.romaji})</span>
                        <span className="skill-breakdown">
                          <span>Reading: {getAccuracyPercent(reading)}% ({reading?.total ?? 0} trials, streak: {reading?.streak ?? 0})</span>
                          <span>Meaning: {getAccuracyPercent(meaning)}% ({meaning?.total ?? 0} trials, streak: {meaning?.streak ?? 0})</span>
                        </span>
                      </div>
                    ))
                  ) : (
                    <p style={{ textAlign: 'center', color: '#aaa', padding: '20px' }}>
                      {showMemorizedOnly ? 'No memorized Hiragana vocabulary items yet.' : 'No Hiragana vocabulary items seen yet.'}
                    </p>
                  )}
                </div>
              </>
            )}

            {statsTab === 'VOCAB_KATAKANA' && (
              <>
                <h4 style={{ marginBottom: '10px' }}>Katakana Vocabulary</h4>
                <div className="stats-summary-card">
                  <div className="stats-summary-row">
                    <span>Words Seen:</span>
                    <span>{vocabKatakanaSeen} / {totalVocabKatakana} ({totalVocabKatakana > 0 ? Math.round((vocabKatakanaSeen / totalVocabKatakana) * 100) : 0}%)</span>
                  </div>
                  <div className="stats-progress-container">
                    <div className="stats-progress-bar seen" style={{ width: `${totalVocabKatakana > 0 ? (vocabKatakanaSeen / totalVocabKatakana) * 100 : 0}%` }} />
                  </div>
                  
                  <div className="stats-summary-row" style={{ marginTop: '8px' }}>
                    <span>Words Memorized:</span>
                    <span>{vocabKatakanaMemorized} / {totalVocabKatakana} ({totalVocabKatakana > 0 ? Math.round((vocabKatakanaMemorized / totalVocabKatakana) * 100) : 0}%)</span>
                  </div>
                  <div className="stats-progress-container">
                    <div className="stats-progress-bar memorized" style={{ width: `${totalVocabKatakana > 0 ? (vocabKatakanaMemorized / totalVocabKatakana) * 100 : 0}%` }} />
                  </div>
                  <div className="stats-footnote">
                    * Memorized estimate: words with correct streak of 3 or more for both reading and meaning.
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', marginTop: '10px' }}>
                  <h5 style={{ margin: 0, color: '#555', fontSize: '15px' }}>
                    {showMemorizedOnly ? 'Memorized Items' : 'All Items Seen'}
                  </h5>
                  <button 
                    className="btn-outline" 
                    style={{ 
                      fontSize: '11px', 
                      padding: '4px 10px', 
                      textTransform: 'none',
                      backgroundColor: showMemorizedOnly ? 'var(--primary)' : 'transparent',
                      color: showMemorizedOnly ? '#fff' : '#777',
                      borderColor: showMemorizedOnly ? 'var(--primary)' : 'var(--border-color)',
                      boxShadow: 'none',
                    }} 
                    onClick={() => setShowMemorizedOnly(!showMemorizedOnly)}
                  >
                    {showMemorizedOnly ? '✓ Showing Memorized Only' : 'Show Memorized Only'}
                  </button>
                </div>

                <div className="difficulty-list">
                  {displayedKatakanaVocab.length > 0 ? (
                    displayedKatakanaVocab.map(({ item, reading, meaning }) => (
                      <div key={item.japanese} className="difficulty-item">
                        <span style={{ fontSize: '18px', fontWeight: 'bold' }}>{item.japanese} ({item.romaji})</span>
                        <span className="skill-breakdown">
                          <span>Reading: {getAccuracyPercent(reading)}% ({reading?.total ?? 0} trials, streak: {reading?.streak ?? 0})</span>
                          <span>Meaning: {getAccuracyPercent(meaning)}% ({meaning?.total ?? 0} trials, streak: {meaning?.streak ?? 0})</span>
                        </span>
                      </div>
                    ))
                  ) : (
                    <p style={{ textAlign: 'center', color: '#aaa', padding: '20px' }}>
                      {showMemorizedOnly ? 'No memorized Katakana vocabulary items yet.' : 'No Katakana vocabulary items seen yet.'}
                    </p>
                  )}
                </div>
              </>
            )}

            {statsTab === 'SENTENCES' && (
              <>
                <h4 style={{ marginBottom: '10px' }}>Common Sentences</h4>
                <div className="stats-summary-card">
                  <div className="stats-summary-row">
                    <span>Sentences Seen:</span>
                    <span>{sentenceSeen} / {totalSentences} ({totalSentences > 0 ? Math.round((sentenceSeen / totalSentences) * 100) : 0}%)</span>
                  </div>
                  <div className="stats-progress-container">
                    <div className="stats-progress-bar seen" style={{ width: `${totalSentences > 0 ? (sentenceSeen / totalSentences) * 100 : 0}%` }} />
                  </div>

                  <div className="stats-summary-row" style={{ marginTop: '8px' }}>
                    <span>Sentences Memorized:</span>
                    <span>{sentenceMemorized} / {totalSentences} ({totalSentences > 0 ? Math.round((sentenceMemorized / totalSentences) * 100) : 0}%)</span>
                  </div>
                  <div className="stats-progress-container">
                    <div className="stats-progress-bar memorized" style={{ width: `${totalSentences > 0 ? (sentenceMemorized / totalSentences) * 100 : 0}%` }} />
                  </div>
                  <div className="stats-footnote">
                    * Memorized estimate: sentences with correct streak of 3 or more for both transliteration and meaning.
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', marginTop: '10px' }}>
                  <h5 style={{ margin: 0, color: '#555', fontSize: '15px' }}>
                    {showMemorizedOnly ? 'Memorized Items' : 'All Items Seen'}
                  </h5>
                  <button
                    className="btn-outline"
                    style={{
                      fontSize: '11px',
                      padding: '4px 10px',
                      textTransform: 'none',
                      backgroundColor: showMemorizedOnly ? 'var(--primary)' : 'transparent',
                      color: showMemorizedOnly ? '#fff' : '#777',
                      borderColor: showMemorizedOnly ? 'var(--primary)' : 'var(--border-color)',
                      boxShadow: 'none',
                    }}
                    onClick={() => setShowMemorizedOnly(!showMemorizedOnly)}
                  >
                    {showMemorizedOnly ? '✓ Showing Memorized Only' : 'Show Memorized Only'}
                  </button>
                </div>

                <div className="difficulty-list">
                  {displayedSentences.length > 0 ? (
                    displayedSentences.map(({ item, reading, meaning }) => (
                      <div key={item.id} className="difficulty-item sentence-item">
                        <div className="sentence-text">
                          <span className="sentence-japanese">{getSentenceDisplayValue(item)}</span>
                          <span className="sentence-romaji">{item.romaji}</span>
                        </div>
                        <span className="skill-breakdown sentence-skill-breakdown">
                          <span>Reading: {getAccuracyPercent(reading)}% ({reading?.total ?? 0} trials, streak: {reading?.streak ?? 0})</span>
                          <span>Meaning: {getAccuracyPercent(meaning)}% ({meaning?.total ?? 0} trials, streak: {meaning?.streak ?? 0})</span>
                        </span>
                      </div>
                    ))
                  ) : (
                    <p style={{ textAlign: 'center', color: '#aaa', padding: '20px' }}>
                      {showMemorizedOnly ? 'No memorized sentence items yet.' : 'No sentence items seen yet.'}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          <button className="btn-primary" style={{ width: '100%', marginTop: '20px' }} onClick={() => setScreen('HOME')}>Back to Home</button>
        </div>
      )}

      {screen === 'REFERENCE' && (
        <div className="home-screen">
          <h1 className="home-title">Kana Reference</h1>
          
          <div className="tabs">
            <button className={`tab-btn ${refTab === 'HIRAGANA' ? 'active' : ''}`} onClick={() => setRefTab('HIRAGANA')}>Hiragana</button>
            <button className={`tab-btn ${refTab === 'KATAKANA' ? 'active' : ''}`} onClick={() => setRefTab('KATAKANA')}>Katakana</button>
          </div>

          <div className="card" style={{ padding: '16px', maxHeight: '60vh', overflowY: 'auto' }}>
            <p style={{ marginBottom: '16px', color: '#777' }}>Click a character to hear its sound</p>
            
            <h4 style={{ textAlign: 'left', margin: '20px 0 10px' }}>Basic Sounds</h4>
            <div className="reference-grid">
              {(refTab === 'HIRAGANA' ? HIRAGANA : KATAKANA).filter(k => k.group === 'basic').map((item, idx) => (
                <div key={idx} className="reference-item" onClick={() => playKanaSound(item.kana)}>
                  <span className="reference-char">{item.kana}</span>
                  <span className="reference-romaji">{item.romaji}</span>
                </div>
              ))}
            </div>

            <h4 style={{ textAlign: 'left', margin: '30px 0 10px' }}>Dakuten / Handakuten</h4>
            <div className="reference-grid">
              {(refTab === 'HIRAGANA' ? HIRAGANA : KATAKANA).filter(k => k.group === 'dakuten').map((item, idx) => (
                <div key={idx} className="reference-item" onClick={() => playKanaSound(item.kana)}>
                  <span className="reference-char">{item.kana}</span>
                  <span className="reference-romaji">{item.romaji}</span>
                </div>
              ))}
            </div>

            <h4 style={{ textAlign: 'left', margin: '30px 0 10px' }}>Combination Sounds (Yōon)</h4>
            <div className="reference-grid">
              {(refTab === 'HIRAGANA' ? HIRAGANA : KATAKANA).filter(k => k.group === 'yoon').map((item, idx) => (
                <div key={idx} className="reference-item" onClick={() => playKanaSound(item.kana)}>
                  <span className="reference-char">{item.kana}</span>
                  <span className="reference-romaji">{item.romaji}</span>
                </div>
              ))}
            </div>
          </div>

          <button className="btn-primary" style={{ width: '100%', marginTop: '20px' }} onClick={() => setScreen('HOME')}>Back to Home</button>
        </div>
      )}

      {screen === 'QUIZ' && (
        <div className="quiz-screen">
          <div className="header">
            <button className="btn-outline" style={{ padding: '8px 16px' }} onClick={resetGame}>Exit</button>
            <div className="score">Score: {score}</div>
          </div>
          
          <div className="progress-bar-container">
            <div className="progress-bar" style={{ width: `${(progress / totalQuestions) * 100}%` }}></div>
          </div>

          <div className="card">
            <div
              className={`kana-display ${mode === 'SENTENCES' ? 'sentence-display' : ''}`}
              onClick={() => playKanaSound(getDisplayValue())}
              style={{ cursor: 'pointer' }}
            >
              {mode === 'SENTENCES' && currentQuestion && 'japanese' in currentQuestion ? (
                <span className="sentence-display-text">
                  {getSentenceDisplayChunks(currentQuestion as Sentence).map((chunk, index) => (
                    <span key={`${chunk}-${index}`} className="sentence-word">{chunk}</span>
                  ))}
                </span>
              ) : (
                getDisplayValue()
              )}
              <div style={{ fontSize: '16px', color: '#aaa', marginTop: '8px' }}>Click to hear sound</div>
            </div>
            <p className={mode === 'SENTENCES' ? 'sentence-prompt' : ''}>
              {isTwoStepMode
                ? (quizStep === 'ROMAJI'
                  ? `How do you read this ${isSentenceMode ? 'sentence' : 'word'}?`
                  : `What does this ${isSentenceMode ? 'sentence' : 'word'} mean?`)
                : 'Select the correct Romaji'}
            </p>
            <div className="options-grid" style={isTwoStepMode ? { gridTemplateColumns: '1fr' } : {}}>
              {options.map((opt, idx) => {
                let isCorrectOption = false;
                const optionClassName = mode === 'SENTENCES'
                  ? 'btn-outline sentence-option'
                  : 'btn-outline';
                if (feedback) {
                  if (isVocabMode) {
                    const word = currentQuestion as Word;
                    isCorrectOption = quizStep === 'ROMAJI' ? opt === word.romaji : opt === word.meaning;
                  } else if (mode === 'SENTENCES') {
                    const sentence = currentQuestion as Sentence;
                    isCorrectOption = quizStep === 'ROMAJI' ? opt === sentence.romaji : opt === sentence.meaning;
                  } else {
                    isCorrectOption = opt === (currentQuestion as Kana).romaji;
                  }
                }
                return (
                  <button 
                    key={idx} 
                    className={`${optionClassName} ${feedback && isCorrectOption ? 'correct-style' : ''}`}
                    onClick={() => handleAnswer(opt)}
                    disabled={feedback !== null}
                  >
                    {opt}
                  </button>
                )
              })}
            </div>
          </div>

          <div className={`feedback-overlay ${feedback ? 'show ' + (feedback.isCorrect ? 'correct' : 'incorrect') : ''}`}>
            <div className="feedback-text">{feedback?.message}</div>
            <button className="btn-primary" onClick={nextQuestion}>Continue</button>
          </div>
        </div>
      )}

      {screen === 'RESULT' && (
        <div className="home-screen">
          <h1 className="home-title">Lesson Complete!</h1>
          <div className="card">
            {isTestMode(mode) ? (
              <>
                <p style={{ fontSize: '24px', fontWeight: 'bold' }}>You got</p>
                <div style={{ fontSize: '64px', color: 'var(--primary)', margin: '20px 0' }}>
                  {score} / {quizDeck.length}
                </div>
                <p>{score} correct words out of {quizDeck.length} seen words</p>
              </>
            ) : (
              <>
                <p style={{ fontSize: '24px', fontWeight: 'bold' }}>You scored</p>
                <div style={{ fontSize: '64px', color: 'var(--primary)', margin: '20px 0' }}>
                  {Math.round((score / totalQuestions) * 100)}%
                </div>
                <p>{score} out of {totalQuestions} correct</p>
              </>
            )}
          </div>
          <button className="btn-primary" style={{ width: '100%' }} onClick={resetGame}>Back to Home</button>
        </div>
      )}
    </div>
  )
}

export default App
