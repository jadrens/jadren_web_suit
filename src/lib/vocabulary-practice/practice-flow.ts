export type PracticeMode = "phonetic" | "meaning" | "word";

export function isWordTypingMode(mode: PracticeMode): boolean {
  return mode !== "word";
}

export function isForgotRetypeActive(mode: PracticeMode, forgotten: boolean, answerCorrect: boolean): boolean {
  return forgotten && !answerCorrect && isWordTypingMode(mode);
}

export function isReadyToAdvance(mode: PracticeMode, forgotten: boolean, answerCorrect: boolean): boolean {
  return answerCorrect || (forgotten && !isWordTypingMode(mode));
}
