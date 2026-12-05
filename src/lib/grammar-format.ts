function formattingError(): never {
  throw new Error("A revisão alterou a formatação. O texto original foi preservado; tente novamente.");
}

function linePrefix(line: string): string {
  let end = /^[\t ]*/.exec(line)![0].length;
  while (line[end] === ">") {
    end++;
    if (line[end] === " " || line[end] === "\t") end++;
  }
  const marker = /^(?:[-+*•‣▪◦]|\d+[.)]|#{1,6})[\t ]+/.exec(line.slice(end));
  if (!marker) return line.slice(0, end);
  end += marker[0].length;
  const checkbox = /^\[[ xX]\][\t ]+/.exec(line.slice(end));
  return line.slice(0, end + (checkbox?.[0].length ?? 0));
}

function linkDestinations(line: string): string[] {
  const destinations: string[] = [];
  let cursor = 0;
  while (cursor < line.length) {
    const labelStart = line.indexOf("[", cursor);
    if (labelStart === -1) break;
    const labelEnd = line.indexOf("]", labelStart + 1);
    if (labelEnd === -1) break;
    cursor = labelEnd + 1;
    if (line[cursor] !== "(") continue;
    const end = line.indexOf(")", cursor + 1);
    if (end === -1) break;
    destinations.push(line.slice(cursor + 1, end));
    cursor = end + 1;
  }
  return destinations;
}

function protectedParts(line: string): string[] {
  const code = [...line.matchAll(/(`+)[^`]*?\1/g)].map((match) => match[0]);
  const urls = [...line.matchAll(/https?:\/\/[^\s<>"']+/g)].map((match) => match[0]);
  const markers = line.match(/\*\*|__|~~|(?<!\*)\*(?!\*)|(?<!_)_(?!_)|(?<!\\)\|/g) ?? [];
  const emoji = [...new Intl.Segmenter("pt-BR", { granularity: "grapheme" }).segment(line)]
    .map((part) => part.segment)
    .filter((part) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(part));
  return [...code, ...urls, ...linkDestinations(line), ...markers, ...emoji];
}

type Fence = { marker: string; length: number };

function nextFence(current: Fence | undefined, delimiter: RegExpExecArray | null, source: string): Fence | undefined {
  if (!delimiter) return current;
  const marker = delimiter[1];
  if (!current) return { marker: marker[0], length: marker.length };
  return marker.startsWith(current.marker) && marker.length >= current.length && !source.slice(delimiter[0].length).trim()
    ? undefined : current;
}

function preserveLine(source: string, revised: string): string {
  if (!source.trim()) return source;
  if (linePrefix(source) !== linePrefix(revised)) formattingError();
  if (JSON.stringify(protectedParts(source)) !== JSON.stringify(protectedParts(revised))) formattingError();
  // Two trailing spaces can be a Markdown hard break.
  return revised.trimEnd() + source.slice(source.trimEnd().length);
}

/** Keeps original line endings and boundary whitespace; rejects changed Markdown structure or code. */
export function preserveGrammarFormatting(original: string, revision: string): string {
  const leading = original.slice(0, original.length - original.trimStart().length);
  const trailing = original.slice(original.trimEnd().length);
  const candidate = leading + revision.trim() + trailing;
  const sourceLines = original.split(/\r\n|\n|\r/);
  const meaningful = candidate.split(/\r\n|\n|\r/).filter((line) => line.trim());
  if (meaningful.length !== sourceLines.filter((line) => line.trim()).length) formattingError();

  let cursor = 0;
  let fence: Fence | undefined;
  const revisedLines = sourceLines.map((source) => {
    const revised = source.trim() ? meaningful[cursor++] : source;
    const delimiter = /^[\t ]*(`{3,}|~{3,})/.exec(source);
    if (!fence && !delimiter) return preserveLine(source, revised);
    if (source !== revised) formattingError();
    fence = nextFence(fence, delimiter, source);
    return source;
  });
  const endings = original.match(/\r\n|\n|\r/g) ?? [];
  return revisedLines.map((line, index) => line + (endings[index] ?? "")).join("");
}
