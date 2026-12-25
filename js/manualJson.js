function cleanManualJson(raw) {
  let text = String(raw ?? '').replace(/^\uFEFF/, '').trim();
  const fenced = text.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/i);
  if (fenced) text = fenced[1].trim();
  return text;
}

function approximateJsonErrorLine(text, parseError) {
  const quoteCounts = [];
  let line = 1;
  let stringStartLine = null;
  let inString = false;
  let escaped = false;

  for (const character of text) {
    if (inString && (character === '\n' || character === '\r' || character.charCodeAt(0) < 0x20)) {
      return line;
    }

    if (character === '\n' || character === '\r') {
      line += 1;
      escaped = false;
      continue;
    }

    if (!quoteCounts[line]) quoteCounts[line] = 0;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (character === '"') {
      quoteCounts[line] += 1;
      if (inString) {
        inString = false;
        stringStartLine = null;
      } else {
        inString = true;
        stringStartLine = line;
      }
    }
  }

  if (inString) return stringStartLine || line;
  const oddQuoteLine = quoteCounts.findIndex((count) => count % 2 === 1);
  if (oddQuoteLine !== -1) return oddQuoteLine;

  const position = parseError.message.match(/position\s+(\d+)/i);
  if (position) return text.slice(0, Number(position[1])).split(/\r\n?|\n/).length;
  const parserLine = parseError.message.match(/\bline\s+(\d+)(?:\s+column|\b)/i);
  return parserLine ? Number(parserLine[1]) : null;
}

function nearbyOperationId(text, lineNumber) {
  if (!lineNumber) return '';
  const lines = text.split(/\r?\n/);
  const start = Math.max(0, lineNumber - 4);
  const end = Math.min(lines.length, lineNumber + 2);
  for (let index = lineNumber - 1; index >= start; index -= 1) {
    const match = lines[index].match(/"id"\s*:\s*"([^"\r\n]*)/);
    if (match) return `، قرب المعرّف «${match[1]}»`;
  }
  for (let index = lineNumber; index < end; index += 1) {
    const match = lines[index].match(/"id"\s*:\s*"([^"\r\n]*)/);
    if (match) return `، قرب المعرّف «${match[1]}»`;
  }
  return '';
}

function invalidJsonError(text, parseError) {
  const lineNumber = approximateJsonErrorLine(text, parseError);
  const location = lineNumber ? ` قرب السطر ${lineNumber}${nearbyOperationId(text, lineNumber)}` : '';
  return new Error(`صياغة JSON غير صحيحة${location}: ${parseError.message}. راجع الأقواس والفواصل وعلامات الاقتباس.`);
}

export function parseManualJson(raw) {
  const text = cleanManualJson(raw);
  if (!text) throw new Error('مربع الأوامر فارغ. الصق أو اكتب أوامر JSON أولاً.');

  try {
    return JSON.parse(text);
  } catch (error) {
    const normalizedQuotes = text.replace(/[“”]/g, '"');
    if (normalizedQuotes !== text) {
      try {
        return JSON.parse(normalizedQuotes);
      } catch (fallbackError) {
        throw invalidJsonError(normalizedQuotes, fallbackError);
      }
    }
    throw invalidJsonError(text, error);
  }
}
