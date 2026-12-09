// Built with Antigravity IDE
import type { AddedLine, DiffFile } from "../types.js";

/** Longer lines are not scanned with regular expressions. */
export const MAX_SCANNED_LINE_LENGTH = 2000;

const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;

/** Replaces every invisible or control character except tab with a marker such as <U+200B>. */
export function showInvisible(text: string): string {
  return text.replace(INVISIBLE, (character) => {
    if (character === "\t") return character;
    const hex = Number(character.codePointAt(0)).toString(16).toUpperCase().padStart(4, "0");
    return `<U+${hex}>`;
  });
}

export function scannableLines(file: DiffFile): AddedLine[] {
  return file.addedLines.filter(({ text }) => text.length <= MAX_SCANNED_LINE_LENGTH);
}

export interface JoinedLines {
  text: string;
  /** Line number in the new file of the character at the given index of `text`. */
  lineAt: (index: number) => number;
}

export function joinAddedLines(file: DiffFile): JoinedLines {
  const lines = scannableLines(file);
  const starts: number[] = [];
  let offset = 0;
  for (const { text } of lines) {
    starts.push(offset);
    offset += text.length + 1;
  }

  return {
    text: lines.map(({ text }) => text).join("\n"),
    lineAt: (index) => {
      let low = 0;
      let high = starts.length - 1;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (Number(starts[middle]) <= index) low = middle;
        else high = middle - 1;
      }
      return lines[low]?.line ?? 1;
    },
  };
}
