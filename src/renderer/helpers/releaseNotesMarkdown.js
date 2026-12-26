import { Marked } from 'marked'

import { equalsAsciiFolded, isTagStart } from '../../platforms/normalize.js'

const GITHUB_ALERT_TYPES = /NOTE|TIP|IMPORTANT|WARNING|CAUTION/i
const GITHUB_ISSUE_URL_PATTERN = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/issues\/(\d+)\/?$/i
const LOCAL_REPOSITORY = 'opentubex/opentubex'
const UPSTREAM_REPOSITORY = 'freetubeapp/freetube'

/**
 * Shortens links to GitHub issues to a reference like #1234.
 *
 * @param {import('marked').Tokens.Link} token
 * @returns {string | false}
 */
function renderIssueLink(token) {
  const match = GITHUB_ISSUE_URL_PATTERN.exec(token.href)

  if (!match) {
    return false
  }

  const [, owner, repository, issueNumber] = match
  const repositoryName = `${owner}/${repository}`
  let label = `${repositoryName}#${issueNumber}`

  if (repositoryName.toLowerCase() === LOCAL_REPOSITORY) {
    label = `#${issueNumber}`
  } else if (repositoryName.toLowerCase() === UPSTREAM_REPOSITORY) {
    label = `${owner}#${issueNumber}`
  }

  return `<a href="${token.href}">${label}</a>`
}

/**
 * Whether a reference starts here instead of in the middle of a word or URL.
 *
 * @param {import('marked').Token[]} tokens
 * @returns {boolean}
 */
function startsNewReference(tokens) {
  return !/[\w/]$/.test(tokens.at(-1)?.raw ?? '')
}

/** @type {import('marked').TokenizerAndRendererExtension} */
const issueReferenceExtension = {
  name: 'issueReference',
  level: 'inline',
  start: (source) => source.search(/#\d+\b/),
  tokenizer(source, tokens) {
    const match = /^#(\d+)\b/.exec(source)

    if (match && !this.lexer.state.inLink && startsNewReference(tokens)) {
      return {
        type: 'issueReference',
        raw: match[0],
        issueNumber: match[1]
      }
    }
  },
  renderer({ issueNumber }) {
    return `<a href="https://github.com/OpenTubeX/OpenTubeX/issues/${issueNumber}">#${issueNumber}</a>`
  }
}

/** @type {import('marked').TokenizerAndRendererExtension} */
const commitReferenceExtension = {
  name: 'commitReference',
  level: 'inline',
  start: (source) => source.search(/\b[\da-f]{40}\b/),
  tokenizer(source, tokens) {
    const match = /^[\da-f]{40}\b/.exec(source)

    if (match && !this.lexer.state.inLink && startsNewReference(tokens)) {
      return {
        type: 'commitReference',
        raw: match[0],
        commitHash: match[0]
      }
    }
  },
  renderer({ commitHash }) {
    return `<a href="https://github.com/OpenTubeX/OpenTubeX/commit/${commitHash}"><code>${commitHash.slice(0, 7)}</code></a>`
  }
}

/**
 * Creates the Markdown renderer used for update release notes.
 *
 * @param {object} [options]
 * @param {import('marked').MarkedExtension[]} [options.extensions]
 * @param {(token: import('marked').Tokens.Link) => string | false} [options.renderLink]
 * @returns {Marked}
 */
export function createReleaseNotesMarkdown({ extensions = [], renderLink = renderIssueLink } = {}) {
  return new Marked({
    extensions: [{
      name: 'githubAlert',
      level: 'block',
      start: (source) => source.match(new RegExp(`^>\\s*\\[!(${GITHUB_ALERT_TYPES.source})\\]`, 'im'))?.index,
      tokenizer(source) {
        const match = new RegExp(`^(?:>\\s*\\[!(${GITHUB_ALERT_TYPES.source})\\][ \\t]*([^\\n]*)(?:\\n|$))((?:>[^\\n]*(?:\\n|$))*)`, 'i').exec(source)
        if (!match) {
          return undefined
        }

        const firstLine = match[2]
        const remainingLines = match[3].replaceAll(/^> ?/gm, '')
        const text = firstLine.length > 0 && remainingLines.length > 0
          ? `${firstLine}\n${remainingLines}`
          : firstLine + remainingLines

        return {
          type: 'githubAlert',
          raw: match[0],
          alertType: match[1].toLowerCase(),
          tokens: this.lexer.blockTokens(text)
        }
      },
      renderer(token) {
        return `<blockquote data-alert="${token.alertType}">\n${this.parser.parse(token.tokens)}</blockquote>\n`
      }
    }, issueReferenceExtension, commitReferenceExtension, ...extensions],
    renderer: {
      link: renderLink,
      // Release notes are the only thing in the prompt, so show collapsible
      // sections expanded instead of making them a second click.
      html: ({ text }) => text.replace(/^<details(?=[\s>])/i, '<details open')
    }
  })
}

/**
 * Where a tag's attributes end, as matching `(?:[^>"']|"[^"]*"|'[^']*')*>`
 * from a position did: quoted attribute values, such as alt text, can
 * contain `>`, and a quoted value ends at its first closing quote, so the
 * scan from a position is forced. It jumps from each `>` or quote to the
 * next through their positions and remembers where each position it
 * visited ends, so a picture full of `<img ` that never closes a tag, or
 * of quoted values, is not rescanned for every tag start, which matching
 * the pattern was quadratic in.
 * @param {string} content
 * @returns {(from: number) => number} the index after the closing `>`, or -1
 */
function quotedTagEnd(content) {
  const positions = (/** @type {string} */ char) => {
    const found = []
    for (let index = content.indexOf(char); index !== -1; index = content.indexOf(char, index + 1)) {
      found.push(index)
    }
    return found
  }
  const closers = positions('>')
  const quotes = { '"': positions('"'), "'": positions("'") }
  const firstAtOrAfter = (/** @type {number[]} */ list, /** @type {number} */ from) => {
    let low = 0
    let high = list.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (list[middle] < from) low = middle + 1
      else high = middle
    }
    return low < list.length ? list[low] : Infinity
  }
  const ends = new Map()
  return (from) => {
    const visited = []
    let pos = from
    let end
    for (;;) {
      if (ends.has(pos)) {
        end = ends.get(pos)
        break
      }
      visited.push(pos)
      const next = Math.min(
        firstAtOrAfter(closers, pos),
        firstAtOrAfter(quotes['"'], pos),
        firstAtOrAfter(quotes["'"], pos)
      )
      if (next === Infinity) {
        end = -1
        break
      }
      if (content[next] === '>') {
        end = next + 1
        break
      }
      const close = firstAtOrAfter(quotes[/** @type {'"' | "'"} */ (content[next])], next + 1)
      if (close === Infinity) {
        end = -1
        break
      }
      pos = close + 1
    }
    for (const visitedPos of visited) ends.set(visitedPos, end)
    return end
  }
}

/**
 * The tags `<name\b(?:[^>"']|"[^"]*"|'[^']*')*>` of a picture's content in
 * order, without overlapping, as matching them with a global
 * case-insensitive pattern did.
 * @param {string} content
 * @param {string} name lowercase tag name
 * @returns {Generator<string>}
 */
function * quotedTags(content, name) {
  const tagEnd = quotedTagEnd(content)
  let pos = 0
  for (;;) {
    let index = content.indexOf('<', pos)
    while (index !== -1 && !isTagStart(content, name, index)) {
      index = content.indexOf('<', index + 1)
    }
    if (index === -1) return
    const end = tagEnd(index + 1 + name.length)
    if (end === -1) {
      pos = index + 1
      continue
    }
    yield content.slice(index, end)
    pos = end
  }
}

/**
 * Replaces each picture element with its img, showing the source for the
 * app's color scheme. Picture sources follow the OS color scheme instead,
 * which can differ from the app theme.
 *
 * @param {string} html
 * @param {'dark' | 'light'} colorScheme
 * @returns {string}
 */
export function resolvePictureColorScheme(html, colorScheme) {
  // The picture elements in order, as replacing
  // `<picture\b[^>]*>([\s\S]*?)<\/picture>` globally and case-insensitively
  // did. Picture starts between two `>` share the tag end at the second
  // one, so only the earliest of them can be the pattern's leftmost match
  // in that stretch, and its content ends at the first closing tag after
  // it; a stretch whose picture has no closing tag after it means no
  // later stretch has one either. Scanning stretch by stretch instead
  // keeps notes of repeated `<picture ` without any `>`, or of pictures
  // without a closing tag, from rescanning the rest for every one of
  // them, which was quadratic.
  let result = ''
  let pos = 0
  for (;;) {
    let found = null
    for (let chunkStart = pos; !found;) {
      const close = html.indexOf('>', chunkStart)
      if (close === -1) return result + html.slice(pos)
      let start = html.indexOf('<', chunkStart)
      while (start !== -1 && start < close && !isTagStart(html, 'picture', start)) {
        start = html.indexOf('<', start + 1)
      }
      if (start === -1 || start >= close) {
        chunkStart = close + 1
        continue
      }
      let contentEnd = html.indexOf('<', close + 1)
      while (contentEnd !== -1 && !equalsAsciiFolded(html, contentEnd, '</picture>')) {
        contentEnd = html.indexOf('<', contentEnd + 1)
      }
      if (contentEnd === -1) return result + html.slice(pos)
      found = { start, content: html.slice(close + 1, contentEnd), end: contentEnd + '</picture>'.length }
    }
    const img = quotedTags(found.content, 'img').next().value ?? ''
    const source = [...quotedTags(found.content, 'source')]
      .find(tag => new RegExp(`\\bmedia=(["'])\\(prefers-color-scheme:\\s*${colorScheme}\\)\\1`, 'i').test(tag))
    const url = source && /\bsrcset=(["'])\s*(\S+?)[\s,"']/i.exec(source)?.[2]
    result += html.slice(pos, found.start) + (url ? img.replace(/\bsrc=(["']).*?\1/i, `src="${url}"`) : img)
    pos = found.end
  }
}
