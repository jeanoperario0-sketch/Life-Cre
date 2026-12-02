/** Wraps or prefixes the selection in a textarea and returns the new value and caret. */
export function applyFormat(el: HTMLTextAreaElement, kind: 'bold' | 'italic' | 'list' | 'link'): { value: string; caret: number } {
  const { value, selectionStart: s, selectionEnd: e } = el
  const picked = value.slice(s, e)
  let insert: string
  if (kind === 'bold') insert = `**${picked || 'bold text'}**`
  else if (kind === 'italic') insert = `*${picked || 'italic text'}*`
  else if (kind === 'link') insert = `[${picked || 'link text'}](https://)`
  else insert = (picked || 'item').split('\n').map((l) => `- ${l}`).join('\n')
  const before = kind === 'list' && s > 0 && value[s - 1] !== '\n' ? '\n' : ''
  const next = value.slice(0, s) + before + insert + value.slice(e)
  return { value: next, caret: s + before.length + insert.length }
}
