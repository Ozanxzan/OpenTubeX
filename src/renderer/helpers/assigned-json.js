/**
 * Extracts the JSON object assigned to a named JavaScript variable.
 *
 * @param {string} source
 * @param {string} variableName
 * @returns {string | undefined}
 */
export function extractAssignedJsonObject(source, variableName) {
  let assignmentStart = source.indexOf(variableName)
  let objectStart = -1

  while (assignmentStart !== -1) {
    // A longer identifier that merely ends with the name is another variable.
    const before = source[assignmentStart - 1]
    let cursor = assignmentStart + variableName.length
    while (/\s/.test(source[cursor])) cursor++
    // YouTube also assigns through `window["ytInitialData"]`. Only that
    // owner counts: another object's same-named key, or a stray quoted
    // name, must not shadow the real assignment later in the page.
    if (source[cursor] === '"' || source[cursor] === '\'') {
      let bracket = assignmentStart - 2
      while (bracket >= 0 && /\s/.test(source[bracket])) bracket--
      let ownerEnd = bracket - 1
      while (ownerEnd >= 0 && /\s/.test(source[ownerEnd])) ownerEnd--
      const isWindowBracket = source[cursor] === before &&
        source[bracket] === '[' &&
        source.slice(ownerEnd - 5, ownerEnd + 1) === 'window' &&
        !/[A-Za-z0-9_$]/.test(source[ownerEnd - 6] ?? '')
      cursor++
      while (/\s/.test(source[cursor])) cursor++
      if (!isWindowBracket || source[cursor] !== ']') {
        assignmentStart = source.indexOf(variableName, assignmentStart + variableName.length)
        continue
      }
      cursor++
      while (/\s/.test(source[cursor])) cursor++
    }

    if (!/[A-Za-z0-9_$]/.test(before ?? '') && source[cursor] === '=') {
      cursor++
      while (/\s/.test(source[cursor])) cursor++

      if (source[cursor] === '{') {
        objectStart = cursor
        break
      }
    }

    assignmentStart = source.indexOf(variableName, assignmentStart + variableName.length)
  }

  if (objectStart === -1) return undefined

  let depth = 0
  let escaped = false
  let inString = false

  for (let index = objectStart; index < source.length; index++) {
    const character = source[index]

    if (inString) {
      if (escaped) {
        escaped = false
      } else if (character === '\\') {
        escaped = true
      } else if (character === '"') {
        inString = false
      }
      continue
    }

    if (character === '"') {
      inString = true
    } else if (character === '{') {
      depth++
    } else if (character === '}') {
      depth--
      if (depth === 0) return source.slice(objectStart, index + 1)
    }
  }

  return undefined
}
