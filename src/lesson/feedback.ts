/** Word-level, order-sensitive comparison for a local final transcript. */
export interface WordMatch {
  target: string[];
  spoken: string[];
  matchedTargetIndexes: number[];
  matchedWords: number;
  targetWords: number;
  percent: number;
}

export function tokenizeWords(value: string): string[] {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function alignWords(targetText: string, transcript: string): WordMatch {
  const target = tokenizeWords(targetText);
  const spoken = tokenizeWords(transcript);
  const rows = target.length + 1;
  const cols = spoken.length + 1;
  const dp = Array.from({ length: rows }, () => new Uint16Array(cols));

  for (let i = target.length - 1; i >= 0; i--) {
    for (let j = spoken.length - 1; j >= 0; j--) {
      dp[i][j] = target[i] === spoken[j]
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const matchedTargetIndexes: number[] = [];
  let i = 0;
  let j = 0;
  while (i < target.length && j < spoken.length) {
    if (target[i] === spoken[j]) {
      matchedTargetIndexes.push(i); i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  const matchedWords = matchedTargetIndexes.length;
  return {
    target,
    spoken,
    matchedTargetIndexes,
    matchedWords,
    targetWords: target.length,
    percent: target.length ? Math.round((matchedWords / target.length) * 100) : 0,
  };
}

