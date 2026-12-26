/**
 * Scans the object starting at `objectStart` by counting braces outside
 * strings, so a `};` or `})` inside a string value does not cut it short.
 * Single-quoted strings count too: the attestation data is loose JSON,
 * which allows them.
 *
 * @param {string} source
 * @param {number} objectStart index of the opening brace
 * @returns {{ text: string, end: number } | undefined} the object text and
 *   the index just past its closing brace
 */
function scanJsonObject(source, objectStart) {
  let depth = 0
  let escaped = false
  let quote = ''

  for (let index = objectStart; index < source.length; index++) {
    const character = source[index]

    if (quote) {
      if (escaped) {
        escaped = false
      } else if (character === '\\') {
        escaped = true
      } else if (character === quote) {
        quote = ''
      }
      continue
    }

    if (character === '"' || character === '\'') {
      quote = character
    } else if (character === '{') {
      depth++
    } else if (character === '}') {
      depth--
      if (depth === 0) return { text: source.slice(objectStart, index + 1), end: index + 1 }
    }
  }

  return undefined
}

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

  return scanJsonObject(source, objectStart)?.text
}

/**
 * Extracts the JSON object passed as the only argument of a named call,
 * such as `ytcfg.set({...})` or `window.ytAtN({...})`.
 *
 * @param {string} source
 * @param {string} callee
 * @returns {string | undefined}
 */
export function extractCallJsonObject(source, callee) {
  let callStart = source.indexOf(callee)

  while (callStart !== -1) {
    const nextSearch = callStart + callee.length
    // A longer identifier that merely ends with the callee is another call,
    // a quote right before it is a string literal, and only the global
    // object may own it through dots: another object's same-named method,
    // such as `foo.ytcfg.set({...})` or `x.window.ytcfg.set({...})`, must
    // not shadow the real call later on, while the global aliases
    // `globalThis.ytcfg.set({...})` and `self.window.ytAtN({...})` are it.
    const before = source[callStart - 1]
    let dot = callStart - 1
    while (dot >= 0 && /\s/.test(source[dot])) dot--
    const hasOwner = source[dot] === '.'
    const owners = []
    while (source[dot] === '.') {
      let ownerEnd = dot - 1
      if (source[ownerEnd] === '?') ownerEnd--
      while (ownerEnd >= 0 && /\s/.test(source[ownerEnd])) ownerEnd--
      let ownerStart = ownerEnd
      while (ownerStart >= 0 && /[A-Za-z0-9_$]/.test(source[ownerStart])) ownerStart--
      owners.unshift(source.slice(ownerStart + 1, ownerEnd + 1))
      dot = ownerStart
      while (dot >= 0 && /\s/.test(source[dot])) dot--
    }
    const globalOwners = ['window', 'globalThis', 'self', 'this']
    if (!/[A-Za-z0-9_$"']/.test(before ?? '') && (!hasOwner || owners.every(owner => globalOwners.includes(owner)))) {
      let cursor = nextSearch
      while (/\s/.test(source[cursor])) cursor++

      if (source[cursor] === '(') {
        cursor++
        while (/\s/.test(source[cursor])) cursor++

        if (source[cursor] === '{') {
          const scanned = scanJsonObject(source, cursor)
          if (scanned) {
            cursor = scanned.end
            while (/\s/.test(source[cursor])) cursor++
            if (source[cursor] === ')') return scanned.text
          }
        }
      }
    }

    callStart = source.indexOf(callee, nextSearch)
  }

  return undefined
}
