// Prints what a task session needs from the phase files and nothing else: the phase intro (title
// through Out of scope), the task's own section, and the sections of the tasks on its `Depends on:`
// line. Run with `npm run task P3-T2`.

import { readdirSync, readFileSync } from 'node:fs'

export interface Doc {
  file: string
  text: string
}

const ID = /P\d+-T\d+/g

// A task's section runs from its `### ID:` heading to the next `##` or `###` heading.
const sectionOf = (id: string, docs: Doc[]) => {
  for (const { text } of docs) {
    const start = text.search(new RegExp(`^### ${id}:`, 'm'))
    if (start < 0) continue
    const rest = text.slice(start)
    const end = rest.slice(4).search(/^##/m)
    return (end < 0 ? rest : rest.slice(0, end + 4)).trimEnd()
  }
  return undefined
}

export function taskContext(id: string, docs: Doc[]): string {
  const own = sectionOf(id, docs)
  if (!own) throw new Error(`No section for ${id} in docs/phases/`)
  const file = docs.find((d) => d.text.includes(own))!
  const tasksAt = file.text.search(/^## Tasks/m)
  if (tasksAt < 0) throw new Error(`${file.file} has no "## Tasks" heading`)
  const intro = file.text.slice(0, tasksAt).replace(/\s*---\s*$/, '')
  // Other IDs on the `Depends on:` line are background; "none" or a phase name adds nothing.
  const deps = (own.match(/^\*\*Depends on:\*\*.*$/m)?.[0].match(ID) ?? []).filter((d) => d !== id)
  const missing = deps.filter((d) => !sectionOf(d, docs))
  return [
    `# ${file.file}: intro\n\n${intro}`,
    own,
    ...deps.flatMap((d) => sectionOf(d, docs) ?? []).map((s) => `# Depends on\n\n${s}`),
    ...(missing.length ? [`(no section found for ${missing.join(', ')})`] : []),
  ].join('\n\n---\n\n')
}

if (import.meta.main) {
  const id = process.argv[2]
  if (!id || !/^P\d+-T\d+$/.test(id)) {
    console.error('Usage: npm run task <ID>   (e.g. P3-T2)')
    process.exit(1)
  }
  const dir = 'docs/phases'
  const docs = readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((file) => ({ file, text: readFileSync(`${dir}/${file}`, 'utf8') }))
  console.log(taskContext(id, docs))
}
